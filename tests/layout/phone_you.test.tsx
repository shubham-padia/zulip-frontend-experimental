import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {PhoneAppearanceControls} from "../../src/layout/phone_appearance_controls.tsx";
import {PhoneYou} from "../../src/layout/phone_you.tsx";
import {user_status_overlay} from "../../src/user_status/user_status_dialog.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {stub_dialog_api} from "../fixtures/dialog.ts";
import {text_with_emoji} from "../fixtures/emoji_text.ts";
import {request_params, stub_fetch_routes, success_response} from "../fixtures/fetch.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_dialog_api();
    window.location.hash = "#inbox";
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    vi.unstubAllGlobals();
});

function render_page(): RenderedApp & {opened: string[]; page: HTMLElement} {
    const opened: string[] = [];
    const app = render_with_app(() => (
        <PhoneYou
            id="you"
            open
            page_ref={() => undefined}
            on_same_view={() => {
                opened.push("same view");
            }}
            on_organization={() => {
                opened.push("organization");
            }}
            on_help={() => {
                opened.push("help");
            }}
        />
    ));
    rendered = app;
    return {...app, opened, page: app.container.querySelector<HTMLElement>(".phone-you")!};
}

function row(page: HTMLElement, label: string): HTMLElement {
    return [...page.querySelectorAll<HTMLElement>(".phone-you-row")].find(
        (element) => element.textContent === label,
    )!;
}

describe("PhoneYou", () => {
    it("names the user and links to their profile, settings and messages", () => {
        const {page, update} = render_page();
        expect(page.querySelector(".phone-you-name")!.textContent).toBe("Iago");
        expect(page.querySelector(".phone-you-role")!.textContent).toBe("Member");
        update((draft) => {
            draft.users[11]!.role = 200;
        });
        expect(page.querySelector(".phone-you-role")!.textContent).toBe("Administrator");
        expect(
            [...page.querySelectorAll("a")].map((link) => [
                link.textContent,
                link.getAttribute("href"),
            ]),
        ).toEqual([
            ["View profile", "#user/11"],
            ["Settings", "#settings/profile"],
            ["Messages you sent", "#narrow/sender/11-Iago"],
            ["Messages with yourself", "#narrow/dm/11-Iago"],
        ]);
    });

    it("opens the organization's and help's menus, and logs out", () => {
        const {page, actions, opened} = render_page();
        row(page, "Organization").click();
        row(page, "Help").click();
        expect(opened).toEqual(["organization", "help"]);
        row(page, "Log out").click();
        expect(actions.calls).toEqual([["log_out"]]);
    });

    it("closes when a link leads to the view under it", () => {
        window.location.hash = "#narrow/dm/11-Iago";
        const {page, opened} = render_page();
        row(page, "Messages with yourself").click();
        expect(opened).toEqual(["same view"]);
    });

    it("sets, shows and clears the user's status", () => {
        const {page, actions, update, state} = render_page();
        expect(page.querySelector(".phone-you-clear-status")).toBeNull();
        row(page, "Set status").click();
        flush();
        expect(user_status_overlay(state).is_open()).toBe(true);

        update((draft) => {
            draft.user_status_texts[11] = "Vacationing";
        });
        const status = page.querySelector(":scope .phone-you-status .phone-you-row")!;
        expect(text_with_emoji(status)).toBe("Edit status Vacationing");
        page.querySelector<HTMLButtonElement>(".phone-you-clear-status")!.click();
        expect(actions.calls).toEqual([
            [
                "update_user_status",
                {status_text: "", emoji_name: "", emoji_code: "", reaction_type: "unicode_emoji"},
            ],
        ]);
    });

    it("turns invisible mode on and off, once the server has saved it", () => {
        const {page, actions, update} = render_page();
        const invisible = page.querySelector<HTMLInputElement>("[role=switch]")!;
        expect(invisible.checked).toBe(false);
        invisible.click();
        expect(actions.calls).toEqual([["change_settings", {presence_enabled: false}]]);
        expect(invisible.checked).toBe(false);
        update((draft) => {
            draft.user_settings.presence_enabled = false;
        });
        expect(invisible.checked).toBe(true);
        invisible.click();
        expect(actions.calls.at(-1)).toEqual(["change_settings", {presence_enabled: true}]);
    });
});

describe("PhoneAppearanceControls", () => {
    it("shows the theme, font size and line spacing, and saves changes", async () => {
        const requests: Record<string, string>[] = [];
        stub_fetch_routes({
            "/json/settings"(init) {
                requests.push(request_params(init));
                return success_response({});
            },
        });
        const state = make_app_state();
        state.settings_data = {user_settings: {color_scheme: 3, web_font_size_px: 15}};
        rendered = render_with_app(() => <PhoneAppearanceControls />, {state});
        const {container} = rendered;
        const themes = [...container.querySelectorAll<HTMLInputElement>("[type=radio]")];
        expect(themes.map((theme) => [theme.closest("label")!.textContent, theme.checked])).toEqual(
            [
                ["Automatic", false],
                ["Light", true],
                ["Dark", false],
            ],
        );
        themes[2]!.click();
        const font_size = container.querySelector<HTMLElement>("[aria-label='Font size']")!;
        const default_button = font_size.querySelector<HTMLElement>(".phone-density-default")!;
        expect(default_button.textContent).toBe("15");
        font_size.querySelector<HTMLElement>("[aria-label='Increase font size']")!.click();
        await vi.waitFor(() => {
            expect(requests).toEqual([{color_scheme: "2"}, {web_font_size_px: "16"}]);
        });
    });
});
