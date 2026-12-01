import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {PreferencesSection} from "../../src/settings/sections/preferences.tsx";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state, make_user} from "../fixtures/app_state.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

import {
    button,
    checkbox,
    choose,
    click_checkbox,
    select,
    settle,
    status_text,
    stub_dialogs,
    stub_settings_routes,
    subsection,
} from "./settings_form_helpers.ts";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_dialogs();
});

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
        expect(checkbox(container, "Enter sends when composing a message").checked).toBe(true);
        expect(select(container, "Time format").value).toBe("false");
        expect(select(container, "Language").value).toBe("en");
        expect(
            container.querySelector<HTMLInputElement>(".settings-button-group-input:checked")
                ?.value,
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
        const dark = [
            ...container.querySelectorAll<HTMLInputElement>(".settings-button-group-input"),
        ].find((input) => input.value === "2")!;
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
        choose(select(container, "Language"), "de");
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
