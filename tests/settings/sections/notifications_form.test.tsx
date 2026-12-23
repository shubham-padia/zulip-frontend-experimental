import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {NotificationsSection} from "../../../src/settings/sections/notifications.tsx";
import {OrganizationLevelUserDefaultsSection} from "../../../src/settings/sections/organization_level_user_defaults.tsx";
import type {AppState} from "../../../src/state/types.ts";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_channel} from "../../fixtures/example_channel.ts";
import {make_user} from "../../fixtures/example_user.ts";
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

const subscriptions = [
    {stream_id: 9, desktop_notifications: true, email_notifications: null},
    {stream_id: 10, desktop_notifications: null},
    {stream_id: 13, desktop_notifications: null},
];

function render_notifications(settings_data: Record<string, unknown> = {}): RenderedApp {
    const state: AppState = make_app_state({
        settings_data: {
            user_settings,
            subscriptions,
            realm_push_notifications_enabled: true,
            realm_digest_emails_enabled: true,
            realm_message_content_allowed_in_email_notifications: true,
            delivery_email: "iago@zulip.com",
            ...settings_data,
        },
    });
    state.channels[9] = make_channel({stream_id: 9, name: "Denmark", is_muted: true});
    state.channels[13] = make_channel({stream_id: 13, name: "Scotland"});
    rendered = render_with_app(() => <NotificationsSection />, {state});
    return rendered;
}

function table_row(container: HTMLElement, label: string): HTMLElement {
    const found = [...container.querySelectorAll<HTMLElement>(".notification-table-row")].find(
        (row) => row.querySelector(".notification-table-label")?.textContent === label,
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
        ":scope .notification-table-customize-select .settings-dropdown-button",
    )!;
}

describe("Notification triggers", () => {
    it("shows the user's settings and the channels that differ", () => {
        const {container} = render_notifications();
        expect(checked_cells(table_row(container, "Channels"))).toEqual([
            false,
            false,
            false,
            false,
            true,
        ]);
        const pm_row = table_row(container, "DMs, mentions, and alerts");
        expect(checked_cells(pm_row)).toEqual([true, false, true, false, false]);
        expect(cells(pm_row)[4]!.disabled).toBe(true);
        // Its header names each checkbox.
        const labelled_by = cells(pm_row)[0]!.getAttribute("aria-labelledby")!.split(" ");
        expect(
            labelled_by.map(
                (id) => document.querySelector(`[id="${CSS.escape(id)}"]`)?.textContent,
            ),
        ).toEqual(["DMs, mentions, and alerts", "Visual"]);
        const denmark = table_row(container, "Denmark");
        expect(checked_cells(denmark)).toEqual([true, false, false, false, true]);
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
        const pm_row = (): HTMLElement => table_row(container, "DMs, mentions, and alerts");
        expect(cells(pm_row())[2]!.disabled).toBe(true);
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
        const customize_row = customize_dropdown(container).closest("tr")!;
        expect(cells(customize_row).every((input) => !input.disabled)).toBe(true);
        click_checkbox(cells(customize_row)[3]!);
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
            draft.settings_data["subscriptions"] = [
                ...subscriptions.slice(0, 2),
                {stream_id: 13, email_notifications: true},
            ];
        });
        expect(checked_cells(table_row(container, "Scotland"))).toEqual([
            false,
            false,
            false,
            true,
            true,
        ]);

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
        const pm_row = table_row(container, "DMs, mentions, and alerts");
        click_checkbox(cells(pm_row)[0]!);
        click_checkbox(cells(pm_row)[2]!);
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
                },
            },
        ]);
    });
});
