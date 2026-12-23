import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {default_page_params} from "../../src/api/server_page.ts";
import {
    close_convert_dialog,
    is_convert_dialog_open,
} from "../../src/demo_organizations/demo_organization.ts";
import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {find_percent_muted} from "../../src/navbar_alerts/muted_messages.ts";
import {navbar_alert} from "../../src/navbar_alerts/navbar_alerts.ts";
import {NavbarAlerts} from "../../src/navbar_alerts/navbar_alerts.tsx";
import type {AppState} from "../../src/state/types.ts";
import {load_muted_messages_alert_dismissal_time} from "../../src/storage/muted_messages_alert_storage.ts";
import {
    UPGRADE_NAG_STORAGE_KEY,
    load_upgrade_nag_dismissal_time,
} from "../../src/storage/upgrade_nag_storage.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";
import {
    json_response,
    request_params,
    stub_fetch_routes,
    success_response,
} from "../fixtures/fetch.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 1);

function state_with(realm: Partial<AppState["realm"]>): AppState {
    const state = make_app_state();
    return {...state, realm: {...state.realm, ...realm}};
}

let rendered: RenderedApp | undefined;

beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({now: NOW});
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
});

describe("navbar_alert", () => {
    it("shows nothing for a current server of a permanent organization", () => {
        expect(navbar_alert(state_with({}), NOW)).toBeUndefined();
    });

    it("warns of a demo organization's deletion first", () => {
        const state = state_with({
            demo_organization_scheduled_deletion_date: (NOW + 10.4 * DAY_MS) / 1000,
            server_needs_upgrade: true,
        });
        expect(navbar_alert(state, NOW)).toEqual({
            kind: "demo_organization_deadline",
            days_remaining: 10,
        });
    });

    it("nags to upgrade the server, except for a week after a dismissal", () => {
        const state = state_with({server_needs_upgrade: true});
        expect(navbar_alert(state, NOW)).toEqual({kind: "server_needs_upgrade"});
        expect(
            navbar_alert(state, NOW, {upgrade_nag_dismissed_at: NOW - 7 * DAY_MS}),
        ).toBeUndefined();
        expect(navbar_alert(state, NOW, {upgrade_nag_dismissed_at: NOW - 7 * DAY_MS - 1})).toEqual({
            kind: "server_needs_upgrade",
        });
    });

    it("tells administrators that the server cannot send email", () => {
        const state = state_with({});
        state.page_params = {...default_page_params, warn_no_email: true};
        expect(navbar_alert(state, NOW)).toBeUndefined();
        state.users[state.current_user_id] = make_user({
            user_id: state.current_user_id,
            role: 200,
        });
        expect(navbar_alert(state, NOW)).toEqual({kind: "outgoing_mail_unconfigured"});
    });
});

describe("navbar_alert for the user's settings", () => {
    const time_zone_settings = (timezone: string, suggest = true): AppState["settings_data"] => ({
        user_settings: {timezone, web_suggest_update_timezone: suggest},
    });
    const alert_kind = (state: AppState): string | undefined => navbar_alert(state, NOW)?.kind;

    beforeEach(() => {
        vi.stubEnv("TZ", "Asia/Tokyo");
    });

    it("offers the computer's time zone, if its clock differs", () => {
        const state = state_with({server_needs_upgrade: true});
        state.settings_data = time_zone_settings("America/New_York");
        expect(navbar_alert(state, NOW)).toEqual({
            kind: "time_zone_offer",
            time_zone: "Asia/Tokyo",
        });
        state.settings_data = time_zone_settings("");
        expect(alert_kind(state)).toBe("time_zone_offer");
        for (const settings of [
            time_zone_settings("Asia/Tokyo"),
            time_zone_settings("Asia/Seoul"),
            time_zone_settings("America/New_York", false),
        ]) {
            state.settings_data = settings;
            expect(alert_kind(state)).toBe("server_needs_upgrade");
        }
    });

    it("offers a spectator no time zone, which takes an account to keep", () => {
        const state = make_app_state({is_spectator: true});
        state.settings_data = time_zone_settings("America/New_York");
        expect(alert_kind(state)).toBeUndefined();
    });

    it("asks administrators to describe an organization after 15 days", () => {
        const state = make_app_state();
        const realm = (realm_description: string, days_old: number): AppState["settings_data"] => ({
            realm_description,
            realm_date_created: (NOW - days_old * DAY_MS) / 1000,
        });
        state.settings_data = realm("", 15);
        expect(alert_kind(state)).toBeUndefined();
        state.users[state.current_user_id]!.role = 200;
        expect(alert_kind(state)).toBe("organization_profile_incomplete");
        state.settings_data = realm("Organization imported from Slack!", 15);
        expect(alert_kind(state)).toBe("organization_profile_incomplete");
        state.settings_data = realm("", 14);
        expect(alert_kind(state)).toBeUndefined();
        state.settings_data = realm("We make tea.", 15);
        expect(alert_kind(state)).toBeUndefined();
    });

    it("asks for the required profile fields that are empty", () => {
        const state = make_app_state();
        const field = {
            id: 4,
            type: 1,
            order: 1,
            name: "Team",
            field_data: "",
            display_in_profile_summary: false,
        };
        state.custom_profile_fields = [{...field, required: false}];
        expect(alert_kind(state)).toBeUndefined();
        state.custom_profile_fields = [{...field, required: true}];
        expect(alert_kind(state)).toBe("profile_missing_required_fields");
        state.users[state.current_user_id]!.profile_data = {
            4: {value: "Tea", rendered_value: null},
        };
        expect(alert_kind(state)).toBeUndefined();
    });

    it("updates the time zone, or stops offering it", async () => {
        const requests: Record<string, string>[] = [];
        stub_fetch_routes({
            "/json/settings"(init) {
                requests.push(request_params(init));
                return requests.length > 2 ? json_response(500, {}) : success_response({});
            },
        });
        const state = make_app_state();
        state.settings_data = time_zone_settings("America/New_York");
        rendered = render_with_app(() => <NavbarAlerts />, {state});
        const click = async (label: string): Promise<void> => {
            [...rendered!.container.querySelectorAll("button")]
                .find((button) => button.textContent === label)!
                .click();
            await vi.waitFor(() => {
                flush();
                expect(hotkey_feedback(rendered!.state).current()).not.toBeUndefined();
            });
        };
        await click("Yes, please!");
        expect(hotkey_feedback(rendered.state).current()).toEqual({
            title: "Time zone updated",
            text: "Your time zone was updated to Asia/Tokyo.",
        });
        hotkey_feedback(rendered.state).hide();
        flush();
        await click("No, don't ask again.");
        expect(requests).toEqual([
            {timezone: "Asia/Tokyo"},
            {web_suggest_update_timezone: "false"},
        ]);
        hotkey_feedback(rendered.state).hide();
        flush();
        await click("Yes, please!");
        expect(hotkey_feedback(rendered.state).current()?.title).toBe("Could not update time zone");
        // The alert goes with the server's event.
        rendered.update((draft) => {
            draft.settings_data = time_zone_settings("America/New_York", false);
        });
        expect(rendered.container.querySelector(".navbar-alert")).toBeNull();
    });
});

describe("an outdated app", () => {
    const label_for = (user_agent: string): string | undefined => {
        vi.spyOn(navigator, "userAgent", "get").mockReturnValue(user_agent);
        rendered = render_with_app(() => <NavbarAlerts />);
        const label = rendered.container.querySelector(".navbar-alert-label")?.textContent;
        rendered.dispose();
        return label;
    };
    const old_browser =
        "Because you're using an unsupported or very old browser, Zulip may not work as expected.";
    const old_desktop_app =
        "Zulip Desktop is not updating automatically. Please upgrade for security updates and other improvements.";

    it("warns of browsers that are known and too old", () => {
        expect(label_for("Chrome/20.0.1132.57")).toBe(old_browser);
        expect(label_for("Chrome/129.0.1132.57")).toBeUndefined();
        expect(label_for("Chrome/1000.0.1132.57")).toBeUndefined();
        expect(label_for("ExperimentalBrowser/20.0.1132.57")).toBeUndefined();
    });

    it("warns of insecure versions of the desktop app", () => {
        const electron = (version: string): string | undefined =>
            label_for(`ZulipElectron/${version} (Linux) Chrome/129.0.0.0`);
        expect(label_for("ZulipDesktop/0.4.4 (Mac)")).toBe(old_desktop_app);
        expect(electron("5.9.2")).toBe(old_desktop_app);
        expect(electron("4.10.0")).toBe(old_desktop_app);
        expect(electron("5.9.3")).toBeUndefined();
        expect(electron("5.10.0")).toBeUndefined();
        expect(electron("6.0.0")).toBeUndefined();
    });
});

describe("an offer to mark many unread messages as read", () => {
    async function render_after_absence(
        days: number,
        count: number,
        old_unreads_missing = false,
    ): Promise<string | undefined> {
        const page = document.createElement("div");
        page.id = "page-params";
        page.dataset["params"] = JSON.stringify({
            furthest_read_time: (NOW - days * DAY_MS) / 1000,
        });
        const fetch_mock = stub_fetch_routes({
            "/zulip-web-app": () => new Response(page.outerHTML),
        });
        const unread_message_ids: Record<number, true> = {};
        for (let id = 1; id <= count; id += 1) {
            unread_message_ids[id] = true;
        }
        rendered = render_with_app(() => <NavbarAlerts />, {
            state: {...make_app_state(), unread_message_ids, old_unreads_missing},
        });
        await vi.advanceTimersByTimeAsync(100);
        flush();
        expect(fetch_mock).toHaveBeenCalledTimes(count > 500 ? 1 : 0);
        return rendered.container.querySelector(".navbar-alert-label")?.textContent;
    }

    it("shows after two days away, past 500 unread messages", async () => {
        expect(await render_after_absence(3, 501)).toBe(
            "Welcome back! You have 501 unread messages. Do you want to mark them all as read?",
        );
        rendered!.dispose();
        expect(await render_after_absence(3, 501, true)).toContain("You have at least 501 unread");
        rendered!.dispose();
        expect(await render_after_absence(1, 501)).toBeUndefined();
        rendered!.dispose();
        expect(await render_after_absence(3, 500)).toBeUndefined();
    });

    it("marks everything as read, or goes away", async () => {
        for (const [label, calls] of [
            ["Yes, please!", [["mark_all_as_read", "all_messages"]]],
            ["No, I'll catch up.", []],
        ] as const) {
            await render_after_absence(3, 501);
            [...rendered!.container.querySelectorAll("button")]
                .find((button) => button.textContent === label)!
                .click();
            await vi.advanceTimersByTimeAsync(0);
            flush();
            expect(rendered!.actions.calls).toEqual(calls);
            expect(rendered!.container.querySelector(".navbar-alert")).toBeNull();
            rendered!.dispose();
        }
    });
});

describe("a warning about muted messages", () => {
    // A state after Recent conversations loaded its history: messages
    // of a muted channel, a visible one and one the user left.
    function state_with_messages(num_muted: number, num_visible: number, num_left = 0): AppState {
        const state = make_app_state();
        state.channels[9]!.is_muted = true;
        let id = 0;
        for (const [channel_id, count] of [
            [9, num_muted],
            [10, num_visible],
            [99, num_left],
        ] as const) {
            for (let i = 0; i < count; i += 1) {
                id += 1;
                state.messages[id] = make_channel_message({id, stream_id: channel_id});
            }
        }
        state.recent_view_history.status = "loaded";
        return state;
    }

    it("needs 5,000 muted messages, over three quarters of all", () => {
        expect(find_percent_muted(state_with_messages(5000, 100), NOW, undefined)).toBe(98);
        expect(find_percent_muted(state_with_messages(5000, 100, 3000), NOW, undefined)).toBe(98);
        expect(find_percent_muted(state_with_messages(4999, 100), NOW, undefined)).toBeUndefined();
        expect(find_percent_muted(state_with_messages(5000, 1667), NOW, undefined)).toBeUndefined();
        expect(find_percent_muted(make_app_state(), NOW, undefined)).toBeUndefined();
    });

    it("counts muted people, and stays away for 90 days", () => {
        const state = state_with_messages(0, 5000);
        state.muted_user_ids[state.messages[1]!.sender_id] = true;
        expect(find_percent_muted(state, NOW, undefined)).toBe(100);
        expect(find_percent_muted(state, NOW, NOW - 90 * DAY_MS)).toBeUndefined();
        expect(find_percent_muted(state, NOW, NOW - 91 * DAY_MS)).toBe(100);
    });

    it("shows once the messages are loaded, until it is dismissed", () => {
        rendered = render_with_app(() => <NavbarAlerts />, {state: state_with_messages(5000, 100)});
        flush();
        const {container} = rendered;
        expect(container.querySelector(".navbar-alert-label")!.textContent).toBe(
            "98% of your recent messages are muted, which may slow down the app.",
        );
        [...container.querySelectorAll("button")]
            .find((button) => button.textContent === "Dismiss for 3 months")!
            .click();
        flush();
        expect(container.querySelector(".navbar-alert")).toBeNull();
        expect(load_muted_messages_alert_dismissal_time()).toBe(NOW);
    });
});

describe("NavbarAlerts", () => {
    it("shows nothing without an alert", () => {
        rendered = render_with_app(() => <NavbarAlerts />);
        expect(rendered.container.querySelector(".navbar-alert")).toBeNull();
    });

    it("warns of a demo organization's deletion, in red in its last week", () => {
        rendered = render_with_app(() => <NavbarAlerts />, {
            state: state_with({
                demo_organization_scheduled_deletion_date: (NOW + 3 * DAY_MS) / 1000,
            }),
        });
        const alert = rendered.container.querySelector(".navbar-alert")!;
        expect(alert.classList.contains("frame-banner-danger")).toBe(true);
        expect(alert.querySelector(".navbar-alert-label")!.textContent).toBe(
            "This demo organization will be automatically deleted in 3 days, unless it's converted into a permanent organization.",
        );
        expect(alert.querySelector("a")!.getAttribute("href")).toBe(
            "https://zulip.com/help/demo-organizations",
        );
        rendered.dispose();

        rendered = render_with_app(() => <NavbarAlerts />, {
            state: state_with({
                demo_organization_scheduled_deletion_date: (NOW + 30 * DAY_MS) / 1000,
            }),
        });
        expect(
            rendered.container
                .querySelector(".navbar-alert")!
                .classList.contains("frame-banner-info"),
        ).toBe(true);
        // Only an owner may convert the organization.
        const convert = (): HTMLButtonElement | undefined =>
            [...rendered!.container.querySelectorAll("button")].find(
                (button) => button.textContent === "Convert",
            );
        expect(convert()).toBeUndefined();
        rendered.update((draft) => {
            draft.users[draft.current_user_id]!.role = 100;
        });
        convert()!.click();
        flush();
        expect(is_convert_dialog_open()).toBe(true);
        close_convert_dialog();
        // Converting the organization removes the alert.
        rendered.update((draft) => {
            draft.realm.demo_organization_scheduled_deletion_date = undefined;
        });
        expect(rendered.container.querySelector(".navbar-alert")).toBeNull();
    });

    it("dismisses the server upgrade alert for a week", () => {
        rendered = render_with_app(() => <NavbarAlerts />, {
            state: state_with({server_needs_upgrade: true}),
        });
        const alert = rendered.container.querySelector(".navbar-alert")!;
        expect(alert.getAttribute("role")).toBe("alert");
        expect(alert.querySelector(".navbar-alert-label")!.textContent).toBe(
            "This Zulip server is running an old version and should be upgraded.",
        );
        const dismiss = [...alert.querySelectorAll("button")].find(
            (button) => button.textContent === "Dismiss for a week",
        )!;
        dismiss.click();
        flush();
        expect(rendered.container.querySelector(".navbar-alert")).toBeNull();
        expect(load_upgrade_nag_dismissal_time()).toBe(NOW);
    });

    it("hides an alert until the next page load when closed", () => {
        localStorage.setItem(UPGRADE_NAG_STORAGE_KEY, "not json");
        rendered = render_with_app(() => <NavbarAlerts />, {
            state: state_with({server_needs_upgrade: true}),
        });
        const close = rendered.container.querySelector<HTMLButtonElement>(".navbar-alert-close")!;
        expect(close.getAttribute("aria-label")).toBe("Close");
        close.click();
        flush();
        expect(rendered.container.querySelector(".navbar-alert")).toBeNull();
        expect(load_upgrade_nag_dismissal_time()).toBeUndefined();
    });

    it("keeps working when storage is blocked", () => {
        vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
            throw new DOMException("Blocked", "SecurityError");
        });
        rendered = render_with_app(() => <NavbarAlerts />, {
            state: state_with({server_needs_upgrade: true}),
        });
        [...rendered.container.querySelectorAll("button")]
            .find((button) => button.textContent === "Dismiss for a week")!
            .click();
        flush();
        expect(rendered.container.querySelector(".navbar-alert")).toBeNull();
    });
});
