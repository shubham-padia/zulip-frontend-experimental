import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {
    close_convert_dialog,
    is_convert_dialog_open,
} from "../../src/demo_organizations/demo_organization.ts";
import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {navbar_alert} from "../../src/navbar_alerts/navbar_alerts.ts";
import {NavbarAlerts} from "../../src/navbar_alerts/navbar_alerts.tsx";
import type {AppState} from "../../src/state/types.ts";
import {
    UPGRADE_NAG_STORAGE_KEY,
    load_upgrade_nag_dismissal_time,
} from "../../src/storage/upgrade_nag_storage.ts";
import {make_app_state} from "../fixtures/app_state.ts";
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
        expect(navbar_alert(state_with({}), NOW, undefined)).toBeUndefined();
    });

    it("warns of a demo organization's deletion first", () => {
        const state = state_with({
            demo_organization_scheduled_deletion_date: (NOW + 10.4 * DAY_MS) / 1000,
            server_needs_upgrade: true,
        });
        expect(navbar_alert(state, NOW, undefined)).toEqual({
            kind: "demo_organization_deadline",
            days_remaining: 10,
        });
    });

    it("nags to upgrade the server, except for a week after a dismissal", () => {
        const state = state_with({server_needs_upgrade: true});
        expect(navbar_alert(state, NOW, undefined)).toEqual({kind: "server_needs_upgrade"});
        expect(navbar_alert(state, NOW, NOW - 7 * DAY_MS)).toBeUndefined();
        expect(navbar_alert(state, NOW, NOW - 7 * DAY_MS - 1)).toEqual({
            kind: "server_needs_upgrade",
        });
    });
});

describe("navbar_alert for the user's settings", () => {
    const time_zone_settings = (timezone: string, suggest = true): AppState["settings_data"] => ({
        user_settings: {timezone, web_suggest_update_timezone: suggest},
    });
    const alert_kind = (state: AppState): string | undefined =>
        navbar_alert(state, NOW, undefined)?.kind;

    beforeEach(() => {
        vi.stubEnv("TZ", "Asia/Tokyo");
    });

    it("offers the computer's time zone, if its clock differs", () => {
        const state = state_with({server_needs_upgrade: true});
        state.settings_data = time_zone_settings("America/New_York");
        expect(navbar_alert(state, NOW, undefined)).toEqual({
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
        expect(alert.classList.contains("navbar-alert-danger")).toBe(true);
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
                .classList.contains("navbar-alert-info"),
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
