import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {OrganizationSettings} from "../../src/settings/sections/organization_settings.tsx";
import {json_response, stub_fetch_routes, success_response} from "../fixtures/fetch.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import {
    DESDEMONA,
    HAMLET,
    IAGO,
    button,
    change_select,
    checkbox,
    dev_state,
    has_button,
    request_params,
    settle,
    subsection,
    toggle,
    type_into,
} from "../fixtures/realm_sections.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";
import {
    choose_dropdown_option,
    close_dropdown,
    dropdown_button,
    dropdown_option_names,
    open_dropdown,
} from "../fixtures/settings_dropdown.ts";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_popover_api();
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    vi.unstubAllGlobals();
});

function render(user_id: number, fields: Record<string, unknown> = {}): RenderedApp {
    rendered = render_with_app(() => <OrganizationSettings />, {
        state: dev_state(user_id, fields),
    });
    return rendered;
}

function select(container: HTMLElement, id: string): HTMLSelectElement {
    return container.querySelector<HTMLSelectElement>(`#${id}`)!;
}

describe("OrganizationSettings", () => {
    it("shows every subsection", () => {
        const {container} = render(DESDEMONA);
        expect(
            [...container.querySelectorAll(".settings-subsection-title")].map(
                (title) => title.textContent,
            ),
        ).toEqual([
            "Billing",
            "Automated messages and emails",
            "Onboarding",
            "Notifications security",
            "Compose settings",
            "Message feed settings",
            "Message retention period",
        ]);
    });

    it("saves the billing group, for owners only", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(DESDEMONA);
        const billing = subsection(container, "Billing");
        expect(billing.querySelector(".settings-help-link")!.getAttribute("href")).toBe(
            "https://zulip.com/help/self-hosted-billing",
        );
        const input = billing.querySelector<HTMLInputElement>(".group-setting-picker-input")!;
        input.focus();
        type_into(input, "owners");
        input.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}));
        await settle();
        button(billing, "Save changes").click();
        await settle();
        expect(JSON.parse(request_params(fetch_mock)["can_manage_billing_group"]!)).toEqual({
            new: {direct_subgroups: [10, 11], direct_members: []},
            old: 11,
        });
    });

    it("opens a group picker's suggestions on a click or typing, not on focus", async () => {
        const {container} = render(DESDEMONA);
        const billing = subsection(container, "Billing");
        const input = billing.querySelector<HTMLInputElement>(".group-setting-picker-input")!;
        const pill_count = billing.querySelectorAll(".group-setting-pill").length;
        const key = (name: string): KeyboardEvent => {
            const event = new KeyboardEvent("keydown", {
                key: name,
                bubbles: true,
                cancelable: true,
            });
            input.dispatchEvent(event);
            return event;
        };
        input.focus();
        await settle();
        expect(input.getAttribute("aria-expanded")).toBe("false");

        // With nothing typed, Tab moves on, even with the list open.
        expect(key("Tab").defaultPrevented).toBe(false);
        input.click();
        await settle();
        expect(input.getAttribute("aria-expanded")).toBe("true");
        expect(key("Tab").defaultPrevented).toBe(false);
        expect(billing.querySelectorAll(".group-setting-pill")).toHaveLength(pill_count);

        // The first Esc closes the list and keeps the focus; the hotkey
        // dispatcher skips a handled key, so the second one is left to
        // close the overlay.
        expect(key("Escape").defaultPrevented).toBe(true);
        await settle();
        expect(input.getAttribute("aria-expanded")).toBe("false");
        expect(document.activeElement).toBe(input);
        expect(key("Escape").defaultPrevented).toBe(false);

        // Typing or the down arrow opens the list again.
        type_into(input, "own");
        await settle();
        expect(input.getAttribute("aria-expanded")).toBe("true");
        key("Escape");
        await settle();
        expect(key("ArrowDown").defaultPrevented).toBe(true);
        await settle();
        expect(input.getAttribute("aria-expanded")).toBe("true");

        // Leaving the field closes it.
        input.blur();
        await settle();
        expect(input.getAttribute("aria-expanded")).toBe("false");
    });

    it("lets administrators change all but billing and retention", () => {
        const {container} = render(IAGO, {realm_plan_type: 2});
        const billing = subsection(container, "Billing");
        expect(billing.querySelector<HTMLInputElement>("input")!.disabled).toBe(true);
        expect(billing.querySelector(".settings-help-link")!.getAttribute("href")).toBe(
            "http://localhost:9991/help/zulip-cloud-billing",
        );
        const retention = subsection(container, "Message retention period");
        expect(retention.querySelector("select")!.disabled).toBe(true);
        expect(dropdown_button(container, "id_realm_default_language").disabled).toBe(false);
    });

    it("saves automated message settings", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(IAGO, {realm_digest_emails_enabled: false});
        const section = subsection(container, "Automated messages and emails");
        expect(
            dropdown_button(section, "id_realm_new_stream_announcements_stream_id").textContent,
        ).toBe("announce");
        const moderation = dropdown_button(section, "id_realm_moderation_request_channel_id");
        expect(moderation.textContent).toBe("Disabled");
        open_dropdown(moderation);
        // Iago is not subscribed to "core team", but can see it.
        const private_names = [
            ...Object.values(rendered!.state.channels),
            ...Object.values(rendered!.state.unsubscribed_channels),
        ]
            .filter((channel) => channel.invite_only)
            .map((channel) => channel.name)
            .toSorted((a, b) => a.localeCompare(b));
        expect(dropdown_option_names(moderation)).toEqual(["Disable", ...private_names]);
        close_dropdown(moderation);
        expect(section.querySelector("#id_realm_digest_weekday")).toBeNull();
        toggle(checkbox(section, "Send weekly digest emails"));
        change_select(select(section, "id_realm_digest_weekday"), "4");
        choose_dropdown_option(
            dropdown_button(section, "id_realm_default_language"),
            "Deutsch (99%)",
        );
        choose_dropdown_option(
            dropdown_button(section, "id_realm_signup_announcements_stream_id"),
            "announce",
        );
        toggle(checkbox(section, "Send automated messages for channel events"));
        button(section, "Save changes").click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({
            digest_emails_enabled: "true",
            digest_weekday: "4",
            default_language: "de",
            signup_announcements_stream_id: "9",
            send_channel_events_messages: "true",
        });
    });

    it("hides digest emails where the server sends none", () => {
        const {container} = render(IAGO, {settings_send_digest_emails: false});
        expect(container.textContent).not.toContain("Send weekly digest emails");
    });

    it("saves onboarding settings and sends a test welcome message", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/realm": () => success_response({}),
            "/json/realm/test_welcome_bot_custom_message": () => success_response({message_id: 42}),
        });
        const {container} = render(IAGO);
        const section = subsection(container, "Onboarding");
        const radios = section.querySelectorAll<HTMLInputElement>("input[type=radio]");
        expect(radios[0]!.checked).toBe(true);
        expect(section.querySelectorAll(".realm-default-avatar")).toHaveLength(8);
        toggle(radios[1]!);
        expect(section.querySelector("#id_realm_welcome_message_custom_text")).toBeNull();
        toggle(checkbox(section, "Send a custom Welcome Bot message"));
        const text = section.querySelector<HTMLTextAreaElement>(
            "#id_realm_welcome_message_custom_text",
        )!;
        expect(button(section, "Send me a test message").disabled).toBe(true);
        type_into(text, "Welcome!");
        button(section, "Send me a test message").click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({welcome_message_custom_text: "Welcome!"});
        const view = section.querySelector<HTMLAnchorElement>(".realm-welcome-message-view")!;
        expect(view.textContent).toBe("View message");
        expect(view.getAttribute("href")).toMatch(/^#narrow\/dm\/5-.*\/near\/42$/);
        toggle(checkbox(section, "Send emails introducing Zulip"));
        button(section, "Save changes").click();
        await settle();
        expect(request_params(fetch_mock, 1)).toEqual({
            default_avatar_source: "G",
            welcome_message_custom_text: "Welcome!",
            send_welcome_emails: "false",
        });
    });

    it("clears the custom welcome message when turned off", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/realm": () => success_response({}),
            "/json/realm/test_welcome_bot_custom_message": () =>
                json_response(400, {result: "error", msg: "Bad", code: "BAD_REQUEST"}),
        });
        const {container} = render(IAGO, {realm_welcome_message_custom_text: "Hi"});
        const section = subsection(container, "Onboarding");
        button(section, "Send me a test message").click();
        await settle();
        expect(section.querySelector(".realm-welcome-message-error")!.textContent).toBe(
            "Error sending message",
        );
        toggle(checkbox(section, "Send a custom Welcome Bot message"));
        expect(section.querySelector("#id_realm_welcome_message_custom_text")).toBeNull();
        button(section, "Save changes").click();
        await settle();
        expect(request_params(fetch_mock, 1)).toEqual({welcome_message_custom_text: ""});
    });

    it("saves notification security settings", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(IAGO);
        const section = subsection(container, "Notifications security");
        toggle(checkbox(section, "Require end-to-end encryption"));
        toggle(checkbox(section, "Allow message content"));
        button(section, "Save changes").click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({
            require_e2ee_push_notifications: "true",
            message_content_allowed_in_email_notifications: "false",
        });
    });

    it("saves a custom Jitsi server, and refuses an invalid one", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(IAGO);
        const section = subsection(container, "Compose settings");
        const jitsi = select(section, "id_realm_jitsi_server_url");
        expect(jitsi.querySelector("option")!.textContent).toBe("https://meet.jit.si (default)");
        change_select(jitsi, "custom");
        const url = section.querySelector<HTMLInputElement>(
            "#id_realm_jitsi_server_url_custom_input",
        )!;
        type_into(url, "not a url");
        expect(button(section, "Save changes").disabled).toBe(true);
        expect(
            section.querySelector(".settings-save-button-wrapper")!.getAttribute("data-tooltip"),
        ).toBe("Cannot save invalid Jitsi server URL.");
        type_into(url, "https://jitsi.example.com");
        change_select(select(section, "id_realm_topics_policy"), "disable_empty_topic");
        button(section, "Save changes").click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({
            jitsi_server_url: '"https://jitsi.example.com"',
            topics_policy: "disable_empty_topic",
        });
    });

    it("hides the Jitsi server for other call providers", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(IAGO, {
            realm_jitsi_server_url: "https://jitsi.example.com",
            server_jitsi_server_url: null,
        });
        const section = subsection(container, "Compose settings");
        const jitsi = select(section, "id_realm_jitsi_server_url");
        expect(jitsi.value).toBe("custom");
        expect(jitsi.querySelector("option")!.textContent).toBe("Disabled");
        change_select(jitsi, "server_default");
        change_select(select(section, "id_realm_video_chat_provider"), "0");
        expect(section.querySelector("#id_realm_jitsi_server_url")).toBeNull();
        button(section, "Save changes").click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({
            video_chat_provider: "0",
            jitsi_server_url: '"default"',
        });
    });

    it("enables the GIF picker setting only with an API key", () => {
        const {container} = render(IAGO, {giphy_api_key: "", tenor_api_key: "", klipy_api_key: ""});
        const gif = select(container, "id_realm_gif_rating_policy");
        expect(gif.disabled).toBe(true);
        rendered!.update((draft) => {
            draft.settings_data["tenor_api_key"] = "key";
        });
        expect(gif.disabled).toBe(false);
    });

    it("saves message feed settings", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(IAGO, {realm_playgrounds: [{pygments_language: "Custom"}]});
        const section = subsection(container, "Message feed settings");
        const language = dropdown_button(section, "id_realm_default_code_block_language");
        expect(language.textContent).toBe("No language set");
        open_dropdown(language);
        expect(dropdown_option_names(language).slice(0, 2)).toEqual(["Disable", "Custom"]);
        close_dropdown(language);
        choose_dropdown_option(language, "python");
        change_select(select(section, "id_realm_media_preview_size"), "200");
        toggle(checkbox(section, "Enable read receipts"));
        toggle(checkbox(section, "Show previews of linked images"));
        toggle(checkbox(section, "Show previews of linked websites"));
        button(section, "Save changes").click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({
            default_code_block_language: "python",
            media_preview_size: "200",
            enable_read_receipts: "false",
            inline_image_preview: "false",
            inline_url_embed_preview: "true",
        });
    });

    it("saves the message retention period", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(DESDEMONA);
        const section = subsection(container, "Message retention period");
        change_select(section.querySelector("select")!, "custom_period");
        const days = section.querySelector<HTMLInputElement>(".realm-time-limit-custom-input")!;
        expect(button(section, "Save changes").disabled).toBe(true);
        expect(
            section.querySelector(".settings-save-button-wrapper")!.getAttribute("data-tooltip"),
        ).toBe("Cannot save invalid message retention period.");
        type_into(days, "30");
        button(section, "Save changes").click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({message_retention_days: "30"});
        expect(has_button(section, "Save changes")).toBe(false);
    });

    it("updates for another client's change", () => {
        const app = render(IAGO);
        app.update((draft) => {
            draft.settings_data["realm_default_language"] = "de";
        });
        expect(dropdown_button(app.container, "id_realm_default_language").textContent).toBe(
            "Deutsch (99%)",
        );
    });

    it("discards a subsection's changes when another client changes it", () => {
        const app = render(IAGO);
        const automated = subsection(app.container, "Automated messages and emails");
        const compose = subsection(app.container, "Compose settings");
        choose_dropdown_option(
            dropdown_button(automated, "id_realm_default_language"),
            "Deutsch (99%)",
        );
        change_select(select(compose, "id_realm_topics_policy"), "disable_empty_topic");
        app.update((draft) => {
            draft.settings_data["realm_send_channel_events_messages"] = true;
        });
        expect(has_button(automated, "Save changes")).toBe(false);
        expect(dropdown_button(automated, "id_realm_default_language").textContent).toBe(
            "English (United States)",
        );
        expect(checkbox(automated, "Send automated messages for channel events").checked).toBe(
            true,
        );
        // Other subsections keep their changes.
        expect(has_button(compose, "Save changes")).toBe(true);
    });

    it("shows members the settings read-only", () => {
        const {container} = render(HAMLET);
        expect(
            [
                ...container.querySelectorAll<HTMLInputElement>(
                    "input:not(.settings-dropdown-search), select, textarea, .settings-dropdown-button",
                ),
            ].every((element) => element.disabled),
        ).toBe(true);
        expect(has_button(container, "Save changes")).toBe(false);
    });
});
