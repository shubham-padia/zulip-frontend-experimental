import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {OrganizationLevelUserDefaultsSection} from "../../../src/settings/sections/organization_level_user_defaults.tsx";
import {PreferencesSection} from "../../../src/settings/sections/preferences.tsx";
import type {AppState} from "../../../src/state/types.ts";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_user} from "../../fixtures/example_user.ts";
import {stub_popover_api} from "../../fixtures/popover.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";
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

function language_button(container: HTMLElement): HTMLButtonElement {
    return field(container, "Language").querySelector<HTMLButtonElement>(
        ".settings-dropdown-button",
    )!;
}

afterEach(() => {
    vi.unstubAllGlobals();
    rendered?.dispose();
    rendered = undefined;
});

const user_settings = {
    default_language: "en",
    twenty_four_hour_time: false,
    color_scheme: 1,
    enter_sends: true,
    web_font_size_px: 16,
    web_line_height_percent: 140,
    emojiset: "google",
    translate_emoticons: false,
    display_emoji_reaction_users: true,
    web_home_view: "inbox",
    user_list_style: 2,
    hide_ai_features: false,
    fluid_layout_width: false,
    starred_message_counts: true,
    demote_inactive_streams: 1,
};

function state_with(fields: Partial<AppState> = {}, role = 400): AppState {
    const state = make_app_state(fields);
    state.users[11] = make_user({user_id: 11, full_name: "Iago", role});
    return state;
}

function render_preferences(settings_data: Record<string, unknown> = {}): RenderedApp {
    rendered = render_with_app(() => <PreferencesSection />, {
        state: state_with({settings_data: {user_settings, ...settings_data}}),
    });
    return rendered;
}

describe("Preferences", () => {
    it("shows the user's settings", () => {
        const {container} = render_preferences();
        const enter_sends = checkbox(container, "Enter sends when composing a message");
        expect(enter_sends.checked).toBe(true);
        // A switch, as it saves at once.
        expect(enter_sends.getAttribute("role")).toBe("switch");
        expect(select(container, "Time format").value).toBe("false");
        expect(language_button(container).textContent).toBe("English (United States)");
        expect(
            container.querySelector<HTMLInputElement>(".theme-picker-input:checked")?.value,
        ).toBe("1");
        expect(container.querySelector(".info-density-value")?.textContent).toBe("16");
        // Only for the organization's defaults.
        expect(container.textContent).not.toContain("Privacy settings");
        // Only where the server can summarize topics.
        expect(container.textContent).not.toContain("Hide AI features");
        expect(container.querySelector(".settings-reset-users-button")).toBeNull();
    });

    it("saves a change at once, and shows that it saved", async () => {
        const sent = stub_settings_routes();
        const {container} = render_preferences();
        click_checkbox(checkbox(container, "Enter sends when composing a message"));
        choose(select(container, "Time format"), "true");
        await settle();
        expect(sent).toEqual([
            {method: "PATCH", path: "/settings", params: {enter_sends: "false"}},
            {method: "PATCH", path: "/settings", params: {twenty_four_hour_time: "true"}},
        ]);
        expect(status_text(subsection(container, "General"))).toBe("Saved");
        expect(checkbox(container, "Enter sends when composing a message").checked).toBe(false);
    });

    it("goes back to the saved value if the change fails", async () => {
        stub_settings_routes(["/settings"]);
        const {container} = render_preferences();
        click_checkbox(checkbox(container, "Show counts for starred messages"));
        await settle();
        expect(checkbox(container, "Show counts for starred messages").checked).toBe(true);
        expect(status_text(subsection(container, "Left sidebar"))).toBe("Bad request");
    });

    it("updates from events, and keeps a change being saved", async () => {
        stub_settings_routes();
        const with_choices = {
            ...user_settings,
            emojiset_choices: [
                {key: "google", text: "Google"},
                {key: "text", text: "Plain text"},
            ],
        };
        const {container, update} = render_preferences({user_settings: with_choices});
        const emoji = subsection(container, "Emoji");
        const checked_emojiset = (): string | undefined =>
            emoji.querySelector<HTMLInputElement>(".settings-radio-input:checked")?.value;
        expect(checked_emojiset()).toBe("google");
        update((draft) => {
            draft.settings_data["user_settings"] = {...with_choices, emojiset: "text"};
        });
        expect(checked_emojiset()).toBe("text");

        click_checkbox(checkbox(container, "Show counts for starred messages"));
        update((draft) => {
            draft.settings_data["user_settings"] = {
                ...with_choices,
                starred_message_counts: true,
                fluid_layout_width: true,
            };
        });
        await settle();
        expect(checkbox(container, "Use full width on wide screens").checked).toBe(true);
        expect(checkbox(container, "Show counts for starred messages").checked).toBe(false);
    });

    it("saves the theme, font size and line spacing", async () => {
        const sent = stub_settings_routes();
        const {container} = render_preferences();
        const dark = [...container.querySelectorAll<HTMLInputElement>(".theme-picker-input")].find(
            (input) => input.value === "2",
        )!;
        dark.click();
        button(container, "Increase font size").click();
        button(container, "Decrease line spacing").click();
        await settle();
        expect(sent.map((request) => request.params)).toEqual([
            {color_scheme: "2"},
            {web_font_size_px: "17"},
            {web_line_height_percent: "131"},
        ]);
        expect(container.querySelector(".info-density-value")?.textContent).toBe("17");
        expect(button(container, "Set font size to default").disabled).toBe(false);
    });

    it("asks for a reload once the language is saved", async () => {
        const sent = stub_settings_routes();
        const {container} = render_preferences();
        language_button(container).click();
        flush();
        const search = field(container, "Language").querySelector<HTMLInputElement>(
            ".settings-dropdown-search",
        )!;
        search.value = "deutsch";
        search.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        search.dispatchEvent(
            new KeyboardEvent("keydown", {key: "Enter", bubbles: true, cancelable: true}),
        );
        await settle();
        expect(sent[0]?.params).toEqual({default_language: "de"});
        expect(status_text(subsection(container, "General"))).toBe(
            "Saved. Please reload for the change to take effect.",
        );
    });

    it("offers hiding AI features where the server can summarize topics", () => {
        const {container} = render_preferences({server_can_summarize_topics: true});
        expect(checkbox(container, "Hide AI features").checked).toBe(false);
    });
});

function render_defaults(role: number, feature_level = 527): RenderedApp {
    const state = state_with(
        {
            settings_data: {
                user_settings,
                realm_user_settings_defaults: {
                    ...user_settings,
                    send_read_receipts: true,
                    email_address_visibility: 1,
                },
                realm_digest_emails_enabled: true,
            },
        },
        role,
    );
    state.realm.zulip_feature_level = feature_level;
    rendered = render_with_app(() => <OrganizationLevelUserDefaultsSection />, {state});
    return rendered;
}

describe("Default user settings", () => {
    it("keeps changes until they are saved", async () => {
        const sent = stub_settings_routes();
        const {container} = render_defaults(200);
        expect(container.querySelector(".organization-level-user-defaults-intro")).not.toBeNull();
        expect(checkbox(container, "Allow other users to view read receipts").checked).toBe(true);
        const starred = checkbox(container, "Show counts for starred messages");
        expect(starred.getAttribute("role")).toBeNull();
        click_checkbox(starred);
        await settle();
        expect(sent).toEqual([]);
        const left_sidebar = subsection(container, "Left sidebar");
        button(left_sidebar, "Discard").click();
        await settle();
        expect(checkbox(container, "Show counts for starred messages").checked).toBe(true);

        click_checkbox(checkbox(container, "Show counts for starred messages"));
        await settle();
        button(left_sidebar, "Save changes").click();
        await settle();
        expect(sent).toEqual([
            {
                method: "PATCH",
                path: "/realm/user_settings_defaults",
                params: {starred_message_counts: "false"},
            },
        ]);
    });

    it("discards changes when another client changes the subsection", async () => {
        const {container, update} = render_defaults(200);
        const left_sidebar = subsection(container, "Left sidebar");
        click_checkbox(checkbox(container, "Show counts for starred messages"));
        await settle();
        expect(left_sidebar.querySelector(".settings-save-discard")).not.toBeNull();
        update((draft) => {
            draft.settings_data["realm_user_settings_defaults"] = {
                ...user_settings,
                send_read_receipts: true,
                email_address_visibility: 1,
                demote_inactive_streams: 2,
            };
        });
        await settle();
        expect(left_sidebar.querySelector(".settings-save-discard")).toBeNull();
        expect(checkbox(container, "Show counts for starred messages").checked).toBe(true);
    });

    it("resets a setting of existing users to the default", async () => {
        const sent = stub_settings_routes();
        const {container} = render_defaults(200);
        const reset = field(container, "Time format").querySelector<HTMLButtonElement>(
            ".settings-reset-users-button",
        )!;
        reset.click();
        await settle();
        const dialog = container.querySelector("dialog")!;
        expect(dialog.textContent).toContain("Reset user configurations?");
        choose(dialog.querySelector("select")!, "skip_edited");
        await settle();
        button(dialog, "Confirm").click();
        await settle();
        expect(sent).toEqual([
            {
                method: "PATCH",
                path: "/settings",
                params: {
                    twenty_four_hour_time: "false",
                    target_users: JSON.stringify({
                        user_ids: [8, 11, 12],
                        skip_if_already_edited: true,
                    }),
                },
            },
        ]);
        expect(status_text(subsection(container, "General"))).toContain("Saved");
    });

    it("offers no reset before the server supports it", () => {
        const {container} = render_defaults(200, 443);
        expect(container.querySelector(".settings-reset-users-button")).toBeNull();
    });

    it("is read-only for users who are not administrators", () => {
        const {container} = render_defaults(400);
        expect(container.querySelector(".organization-level-user-defaults-intro")).toBeNull();
        expect(container.querySelector(".settings-reset-users-button")).toBeNull();
        expect(checkbox(container, "Allow other users to view read receipts").disabled).toBe(true);
        expect(select(container, "Time format").disabled).toBe(true);
        expect(button(container, "Increase font size").disabled).toBe(true);
    });
});
