import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {PhoneYou} from "../../src/layout/phone_you.tsx";
import {user_status_overlay} from "../../src/user_status/user_status_dialog.tsx";
import {stub_dialog_api} from "../fixtures/dialog.ts";
import {text_with_emoji} from "../fixtures/emoji_text.ts";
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
