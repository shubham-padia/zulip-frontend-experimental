import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {NotificationsSection} from "../../../src/settings/sections/notifications.tsx";
import {OrganizationLevelUserDefaultsSection} from "../../../src/settings/sections/organization_level_user_defaults.tsx";
import type {AppState} from "../../../src/state/types.ts";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_channel} from "../../fixtures/example_channel.ts";
import {make_user} from "../../fixtures/example_user.ts";
import {json_response, stub_fetch_routes} from "../../fixtures/fetch.ts";
import {stub_popover_api} from "../../fixtures/popover.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";
import {
    choose_dropdown_option,
    dropdown_option_names,
    open_dropdown,
} from "../../fixtures/settings_dropdown.ts";
import {
    button,
    checkbox,
    choose,
    click_checkbox,
    field,
    select,
    settle,
    status_text,
    stub_dialogs,
    stub_settings_routes,
    subsection,
} from "../../fixtures/settings_form.ts";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_dialogs();
    stub_popover_api();
});

afterEach(() => {
    vi.unstubAllGlobals();
    rendered?.dispose();
    rendered = undefined;
});

const user_settings = {
    enable_stream_desktop_notifications: false,
    enable_stream_audible_notifications: false,
    enable_stream_push_notifications: false,
    enable_stream_email_notifications: false,
    wildcard_mentions_notify: true,
    enable_desktop_notifications: true,
    enable_sounds: false,
    enable_offline_push_notifications: true,
    enable_offline_email_notifications: false,
    enable_followed_topic_desktop_notifications: true,
    enable_followed_topic_audible_notifications: false,
    enable_followed_topic_push_notifications: true,
    enable_followed_topic_email_notifications: true,
    enable_followed_topic_wildcard_mentions_notify: true,
    notification_sound: "zulip",
    available_notification_sounds: ["ding", "zulip"],
    email_notifications_batching_period_seconds: 120,
    message_content_in_email_notifications: true,
    enable_digest_emails: true,
    enable_login_emails: true,
    enable_marketing_emails: false,
};

function render_notifications(settings_data: Record<string, unknown> = {}): RenderedApp {
    const state: AppState = make_app_state({
        settings_data: {
            user_settings,
            realm_push_notifications_enabled: true,
            realm_digest_emails_enabled: true,
            realm_message_content_allowed_in_email_notifications: true,
            delivery_email: "iago@zulip.com",
            ...settings_data,
        },
    });
    state.channels[9] = make_channel({
        stream_id: 9,
        name: "Denmark",
        is_muted: true,
        desktop_notifications: true,
    });
    state.channels[13] = make_channel({stream_id: 13, name: "Scotland"});
    rendered = render_with_app(() => <NotificationsSection />, {state});
    return rendered;
}

function table_row(container: HTMLElement, label: string): HTMLElement {
    const found = [...container.querySelectorAll<HTMLElement>(".notification-table-row")].find(
        (row) => row.querySelector(":scope .notification-table-label [id]")?.textContent === label,
    );
    if (found === undefined) {
        throw new Error(`No row ${label}`);
    }
    return found;
}

function cells(row: HTMLElement): HTMLInputElement[] {
    return [...row.querySelectorAll<HTMLInputElement>(".notification-table-checkbox")];
}

function checked_cells(row: HTMLElement): boolean[] {
    return cells(row).map((input) => input.checked);
}

function customize_dropdown(container: HTMLElement): HTMLButtonElement {
    return container.querySelector<HTMLButtonElement>(
        ":scope .notification-table-customize .settings-dropdown-button",
    )!;
}

describe("Notification triggers", () => {
    it("shows the user's settings and the channels that differ", () => {
        const {container} = render_notifications();
        expect(checked_cells(table_row(container, "Other channel messages"))).toEqual([
            false,
            false,
            false,
            false,
        ]);
        const pm_row = table_row(container, "Direct messages and mentions");
        expect(checked_cells(pm_row)).toEqual([true, false, true, false]);
        // Its header names each checkbox.
        const labelled_by = cells(pm_row)[0]!.getAttribute("aria-labelledby")!.split(" ");
        expect(
            labelled_by.map(
                (id) => document.querySelector(`[id="${CSS.escape(id)}"]`)?.textContent,
            ),
        ).toEqual(["Direct messages and mentions", "Desktop"]);
        const denmark = table_row(container, "Denmark");
        expect(checked_cells(denmark)).toEqual([true, false, false, false]);
        expect(denmark.querySelector(".notification-table-unmute")).not.toBeNull();
        expect(container.querySelector(".notification-table-channel-row")).toBe(denmark);
        const customize = customize_dropdown(container);
        expect(customize.getAttribute("aria-label")).toBe("Customize another channel");
        expect(customize.textContent).toBe("Customize another channel");
        open_dropdown(customize);
        expect(dropdown_option_names(customize)).toEqual(["Scotland", "Verona"]);
    });

    it("saves a change at once", async () => {
        const sent = stub_settings_routes();
        const {container} = render_notifications();
        click_checkbox(cells(table_row(container, "Followed topics"))[1]!);
        await settle();
        expect(sent).toEqual([
            {
                method: "PATCH",
                path: "/settings",
                params: {enable_followed_topic_audible_notifications: "true"},
            },
        ]);
        expect(status_text(subsection(container, "Notification triggers"))).toBe("Saved");
    });

    it("asks before the last DM and mention notification is turned off", async () => {
        const sent = stub_settings_routes();
        const {container} = render_notifications({realm_push_notifications_enabled: false});
        const pm_row = (): HTMLElement => table_row(container, "Direct messages and mentions");
        // Nothing can be set for mobile notifications there.
        expect(cells(pm_row())).toHaveLength(3);
        expect(
            pm_row().querySelector(".notification-table-unavailable")!.getAttribute("data-tooltip"),
        ).toBe("Mobile push notifications are not enabled on this server.");
        click_checkbox(cells(pm_row())[0]!);
        await settle();
        const dialog = container.querySelector("dialog")!;
        expect(dialog.textContent).toContain("Disable notifications?");
        button(dialog, "Cancel").click();
        await settle();
        expect(sent).toEqual([]);
        expect(cells(pm_row())[0]!.checked).toBe(true);

        click_checkbox(cells(pm_row())[0]!);
        await settle();
        button(container.querySelector("dialog")!, "Confirm").click();
        await settle();
        expect(sent.map((request) => request.params)).toEqual([
            {enable_desktop_notifications: "false"},
        ]);
    });

    it("customizes a channel, and resets it", async () => {
        const sent = stub_settings_routes();
        const {container, update} = render_notifications();
        choose_dropdown_option(customize_dropdown(container), "Scotland");
        await settle();
        const row = table_row(container, "Scotland");
        expect(row.textContent).toContain("Same as other channels");
        expect(document.activeElement).toBe(cells(row)[0]);
        click_checkbox(cells(row)[3]!);
        await settle();
        expect(sent).toEqual([
            {
                method: "POST",
                path: "/users/me/subscriptions/properties",
                params: {
                    subscription_data: JSON.stringify([
                        {stream_id: 13, property: "email_notifications", value: true},
                    ]),
                },
            },
        ]);
        expect(customize_dropdown(container).textContent).toBe("Customize another channel");

        update((draft) => {
            draft.channels[13]!.email_notifications = true;
        });
        expect(checked_cells(table_row(container, "Scotland"))).toEqual([
            false,
            false,
            false,
            true,
        ]);
        expect(table_row(container, "Scotland").textContent).toContain("Has its own settings");

        button(table_row(container, "Scotland"), "Reset to default notifications").focus();
        button(table_row(container, "Scotland"), "Reset to default notifications").click();
        await settle();
        const dialog = container.querySelector("dialog")!;
        expect(dialog.textContent).toContain(
            "Are you sure you want to reset notifications for Scotland?",
        );
        button(dialog, "Confirm").click();
        await settle();
        expect(JSON.parse(sent[1]!.params["subscription_data"]!)).toEqual([
            {stream_id: 13, property: "is_muted", value: false},
            {stream_id: 13, property: "desktop_notifications", value: false},
            {stream_id: 13, property: "audible_notifications", value: false},
            {stream_id: 13, property: "push_notifications", value: false},
            {stream_id: 13, property: "email_notifications", value: false},
            {stream_id: 13, property: "wildcard_mentions_notify", value: true},
        ]);

        // The row leaves with its last difference, and hands on the focus.
        expect(document.activeElement).toBe(
            button(table_row(container, "Scotland"), "Reset to default notifications"),
        );
        update((draft) => {
            draft.channels[13]!.email_notifications = false;
        });
        expect(() => table_row(container, "Scotland")).toThrow("No row Scotland");
        expect(document.activeElement).toBe(customize_dropdown(container));
    });

    it("keeps the focus when the row goes before its dialog closes", async () => {
        stub_settings_routes();
        const {container, update} = render_notifications();
        const reset = button(table_row(container, "Denmark"), "Reset to default notifications");
        reset.focus();
        reset.click();
        await settle();
        button(container.querySelector("dialog")!, "Confirm").click();
        update((draft) => {
            draft.channels[9]!.desktop_notifications = false;
        });
        await settle();
        expect(container.querySelector("dialog")).toBeNull();
        expect(document.activeElement).toBe(customize_dropdown(container));
    });

    it("takes away the row of a channel that was left as it is", () => {
        const {container} = render_notifications();
        choose_dropdown_option(customize_dropdown(container), "Scotland");
        button(table_row(container, "Scotland"), "Reset to default notifications").click();
        flush();
        expect(container.querySelector("dialog")).toBeNull();
        expect(() => table_row(container, "Scotland")).toThrow("No row Scotland");
        expect(document.activeElement).toBe(customize_dropdown(container));
    });

    it("sets whether @all counts as a mention with one switch", async () => {
        const sent = stub_settings_routes();
        const {container} = render_notifications();
        const all_mentions = checkbox(container, "Messages to everyone (@all)");
        expect(all_mentions.checked).toBe(true);
        click_checkbox(all_mentions);
        await settle();
        expect(sent.map((request) => request.params)).toEqual([
            {
                wildcard_mentions_notify: "false",
                enable_followed_topic_wildcard_mentions_notify: "false",
            },
        ]);
    });

    it("keeps the switch as it was when the change fails", async () => {
        stub_fetch_routes({
            "/json/settings": () =>
                json_response(400, {result: "error", msg: "Try again", code: "BAD_REQUEST"}),
        });
        const {container} = render_notifications();
        const all_mentions = checkbox(container, "Messages to everyone (@all)");
        click_checkbox(all_mentions);
        await settle();
        expect(all_mentions.checked).toBe(true);
        expect(status_text(subsection(container, "Notification triggers"))).toContain("Try again");
    });

    it("turns the switch into a column when a channel then differs", () => {
        const {container, update} = render_notifications();
        update((draft) => {
            draft.channels[9]!.wildcard_mentions_notify = true;
        });
        checkbox(container, "Messages to everyone (@all)").focus();
        update((draft) => {
            draft.user_settings.wildcard_mentions_notify = false;
            draft.user_settings.enable_followed_topic_wildcard_mentions_notify = false;
        });
        expect(container.textContent).not.toContain("Messages to everyone (@all)");
        expect(document.activeElement).toBe(cells(table_row(container, "Followed topics"))[4]);
        expect(checked_cells(table_row(container, "Denmark"))[4]).toBe(true);
    });

    it("sets it for each kind of message in a column", async () => {
        const sent = stub_settings_routes();
        const {container} = render_notifications();
        const pm_row = table_row(container, "Direct messages and mentions");
        button(container, "Set it for each kind").click();
        flush();
        expect(container.textContent).not.toContain("Messages to everyone (@all)");
        // Not for direct messages, which have no such mentions.
        expect(cells(pm_row)).toHaveLength(4);
        const followed = cells(table_row(container, "Followed topics"));
        expect(document.activeElement).toBe(followed[4]);
        click_checkbox(followed[4]!);
        await settle();
        click_checkbox(cells(table_row(container, "Denmark"))[4]!);
        await settle();
        expect(sent.map((request) => request.params)).toEqual([
            {enable_followed_topic_wildcard_mentions_notify: "false"},
            {
                subscription_data: JSON.stringify([
                    {stream_id: 9, property: "wildcard_mentions_notify", value: false},
                ]),
            },
        ]);
    });

    it("shows that column where the answers differ", () => {
        const {container} = render_notifications({
            user_settings: {...user_settings, wildcard_mentions_notify: false},
        });
        expect(checked_cells(table_row(container, "Followed topics"))[4]).toBe(true);
        expect(checked_cells(table_row(container, "Other channel messages"))[4]).toBe(false);
        expect(container.textContent).not.toContain("Set it for each kind");
    });

    it("unmutes a channel", async () => {
        const sent = stub_settings_routes();
        const {container} = render_notifications();
        button(table_row(container, "Denmark"), "Unmute").click();
        await settle();
        expect(JSON.parse(sent[0]!.params["subscription_data"]!)).toEqual([
            {stream_id: 9, property: "is_muted", value: false},
        ]);
    });
});

describe("Notification settings", () => {
    it("turns the sound off unless an audible notification is on", () => {
        const {container} = render_notifications();
        const sound = select(container, "Notification sound");
        expect(sound.disabled).toBe(true);
        expect([...sound.options].map((option) => option.text)).toEqual(["None", "Ding", "Zulip"]);
        expect(button(container, "Play sound").disabled).toBe(true);
    });

    it("asks for permission to show desktop notifications", async () => {
        const request_permission = vi.fn(async () => {
            await Promise.resolve();
            return "granted" as const;
        });
        const notification_mock = vi.fn();
        vi.stubGlobal(
            "Notification",
            Object.assign(notification_mock, {
                permission: "default",
                requestPermission: request_permission,
            }),
        );
        const {container} = render_notifications();
        const desktop = subsection(container, "Desktop message notifications");
        expect(desktop.textContent).toContain(
            "Zulip needs your permission to enable desktop notifications.",
        );
        button(desktop, "Enable notifications").click();
        await settle();
        expect(request_permission).toHaveBeenCalled();
        expect(desktop.textContent).not.toContain("Zulip needs your permission");
        expect(button(desktop, "Send a test notification")).toBeDefined();
    });

    it("sets a custom delay for notification emails", async () => {
        const sent = stub_settings_routes();
        const {container} = render_notifications();
        const delay = "Delay before sending message notification emails";
        choose(select(container, delay), "custom_period");
        await settle();
        const minutes = field(container, delay).querySelector<HTMLInputElement>(
            ".notifications-custom-period-input",
        )!;
        expect(minutes.value).toBe("2");
        minutes.value = "soon";
        minutes.dispatchEvent(new Event("change", {bubbles: true}));
        minutes.value = "3";
        minutes.dispatchEvent(new Event("change", {bubbles: true}));
        await settle();
        choose(select(container, delay), "600");
        await settle();
        expect(sent.map((request) => request.params)).toEqual([
            {email_notifications_batching_period_seconds: "180"},
            {email_notifications_batching_period_seconds: "600"},
        ]);
        expect(field(container, delay).querySelector(".notifications-custom-period-input")).toBe(
            null,
        );
    });

    it("shows what the organization allows", () => {
        const {container} = render_notifications({
            realm_push_notifications_enabled: false,
            realm_digest_emails_enabled: false,
            realm_message_content_allowed_in_email_notifications: false,
        });
        expect(subsection(container, "Mobile message notifications").textContent).toContain(
            "Mobile push notifications are not enabled on this server.",
        );
        expect(checkbox(container, "Send mobile notifications even if I'm online").disabled).toBe(
            true,
        );
        expect(
            checkbox(container, "Include message content in message notification emails").disabled,
        ).toBe(true);
        const other = subsection(container, "Other emails");
        expect(other.textContent).not.toContain("digest");
        expect(other.textContent).not.toContain("newsletter");
    });

    it("offers the newsletter on Zulip Cloud", () => {
        const app = render_notifications();
        app.update((draft) => {
            draft.page_params = {...draft.page_params, corporate_enabled: true};
        });
        const {container} = app;
        expect(
            checkbox(container, "Send me Zulip's low-traffic newsletter (a few emails a year)")
                .checked,
        ).toBe(false);
        expect(checkbox(container, "Send digest emails when I'm away").checked).toBe(true);
    });
});

describe("Default notification settings", () => {
    function render_defaults(digest: boolean, role = 200): RenderedApp {
        const state = make_app_state({
            settings_data: {
                realm_user_settings_defaults: {...user_settings, enable_sounds: true},
                realm_push_notifications_enabled: true,
                realm_digest_emails_enabled: digest,
            },
        });
        state.users[11] = make_user({user_id: 11, full_name: "Iago", role});
        rendered = render_with_app(() => <OrganizationLevelUserDefaultsSection />, {state});
        return rendered;
    }

    it("has no channel rows and no permission banner", () => {
        const {container} = render_defaults(true);
        expect(container.querySelector(".notification-table-customize")).toBeNull();
        expect(container.textContent).not.toContain("Zulip needs your permission");
        expect(checkbox(container, "Send digest emails when user is away").checked).toBe(true);
        const other = subsection(container, "Other emails");
        expect(other.textContent).not.toContain("newsletter");
        expect(other.textContent).not.toContain("new logins");
    });

    it("is read-only for users who are not administrators", () => {
        const {container} = render_defaults(true, 400);
        expect(
            [...container.querySelectorAll<HTMLButtonElement>("button")].filter(
                (element) => !element.disabled,
            ),
        ).toEqual([]);
    });

    it("saves the triggers table without asking", async () => {
        const sent = stub_settings_routes();
        const {container} = render_defaults(false);
        expect(container.textContent).not.toContain("Other emails");
        const pm_row = table_row(container, "Direct messages and mentions");
        click_checkbox(cells(pm_row)[0]!);
        click_checkbox(cells(pm_row)[2]!);
        click_checkbox(checkbox(container, "Messages to everyone (@all)"));
        await settle();
        expect(container.querySelector("dialog")).toBeNull();
        button(subsection(container, "Notification triggers"), "Save changes").click();
        await settle();
        expect(sent).toEqual([
            {
                method: "PATCH",
                path: "/realm/user_settings_defaults",
                params: {
                    enable_desktop_notifications: "false",
                    enable_offline_push_notifications: "false",
                    wildcard_mentions_notify: "false",
                    enable_followed_topic_wildcard_mentions_notify: "false",
                },
            },
        ]);
    });
});
