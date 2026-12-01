import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {PersonalMenu, user_role_label} from "../../src/layout/personal_menu.tsx";
import {user_status_overlay} from "../../src/user_status/user_status_dialog.tsx";
import {stub_dialog_api} from "../fixtures/dialog.ts";
import {text_with_emoji} from "../fixtures/emoji_text.ts";
import {is_popover_open, stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_popover_api();
    stub_dialog_api();
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

function open_menu(app: RenderedApp): HTMLElement {
    const button = app.container.querySelector<HTMLButtonElement>(".personal-menu-button")!;
    const menu = app.container.querySelector<HTMLElement>(".personal-menu")!;
    expect(button.getAttribute("popovertarget")).toBe(menu.id);
    menu.showPopover();
    flush();
    return menu;
}

function labels(menu: HTMLElement): string[] {
    return [...menu.querySelectorAll(".navbar-menu-item")].map((item) => item.textContent);
}

describe("PersonalMenu", () => {
    it("shows the current user's avatar and presence in the navbar", () => {
        rendered = render_with_app(() => <PersonalMenu />);
        const button =
            rendered.container.querySelector<HTMLButtonElement>(".personal-menu-button")!;
        expect(button.getAttribute("aria-label")).toBe("Personal menu");
        expect(button.getAttribute("aria-haspopup")).toBe("menu");
        expect(button.querySelector("img")!.getAttribute("src")).toBe("/avatar/11");
        expect(button.querySelector(".personal-avatar-circle-active")).not.toBeNull();

        rendered.update((draft) => {
            draft.users[11]!.avatar_url = "/user_avatars/iago.png";
            draft.user_settings.presence_enabled = false;
        });
        expect(button.querySelector("img")!.getAttribute("src")).toBe("/user_avatars/iago.png");
        expect(button.querySelector(".personal-avatar-circle-offline")).not.toBeNull();
    });

    it("names the user and their role", () => {
        rendered = render_with_app(() => <PersonalMenu />);
        const menu = open_menu(rendered);
        expect(menu.querySelector(".personal-menu-name")!.textContent).toBe("Iago");
        expect(menu.querySelector(".personal-menu-role")!.textContent).toBe("Member");
        rendered.update((draft) => {
            draft.users[11]!.role = 200;
        });
        expect(menu.querySelector(".personal-menu-role")!.textContent).toBe("Administrator");
        expect([100, 200, 300, 400, 600].map((role) => user_role_label(role))).toEqual([
            "Owner",
            "Administrator",
            "Moderator",
            "Member",
            "Guest",
        ]);
    });

    it("has the items this client supports, and focuses the first", () => {
        rendered = render_with_app(() => <PersonalMenu />);
        const button = rendered.container.querySelector(".personal-menu-button")!;
        expect(button.getAttribute("aria-expanded")).toBe("false");
        const menu = open_menu(rendered);
        expect(button.getAttribute("aria-expanded")).toBe("true");
        expect(labels(menu)).toEqual([
            "Set status",
            "Go invisible",
            "View your profile",
            "View messages with yourself",
            "Settings",
            "Log out",
        ]);
        expect(menu.querySelector("[role=menu]")!.getAttribute("aria-label")).toBe("Personal menu");
        expect(document.activeElement).toBe(menu.querySelector(".navbar-menu-item"));
        expect(
            [...menu.querySelectorAll<HTMLAnchorElement>("a.navbar-menu-item")].map((link) =>
                link.getAttribute("href"),
            ),
        ).toEqual(["#user/11", "#narrow/dm/11-Iago", "#settings/profile"]);
    });

    it("turns invisible mode on and off", () => {
        rendered = render_with_app(() => <PersonalMenu />);
        const menu = open_menu(rendered);
        const invisible_item = (): HTMLElement =>
            menu.querySelectorAll<HTMLElement>(".navbar-menu-item")[1]!;
        invisible_item().click();
        expect(rendered.actions.calls).toEqual([["set_presence_enabled", false]]);
        expect(is_popover_open(menu)).toBe(false);

        rendered.update((draft) => {
            draft.user_settings.presence_enabled = false;
        });
        open_menu(rendered);
        expect(labels(menu)[1]).toBe("Turn off invisible mode");
        invisible_item().click();
        expect(rendered.actions.calls.at(-1)).toEqual(["set_presence_enabled", true]);
    });

    it("opens the Set status dialog", () => {
        rendered = render_with_app(() => <PersonalMenu />);
        const menu = open_menu(rendered);
        menu.querySelector<HTMLButtonElement>(".navbar-menu-item")!.click();
        flush();
        expect(is_popover_open(menu)).toBe(false);
        expect(user_status_overlay(rendered.state).is_open()).toBe(true);
        expect(document.querySelector(".user-status-dialog")!.hasAttribute("open")).toBe(true);
    });

    it("shows the user's status, live, and clears it", () => {
        rendered = render_with_app(() => <PersonalMenu />);
        const menu = open_menu(rendered);
        expect(menu.querySelector(".personal-menu-status")).toBeNull();

        rendered.update((draft) => {
            draft.user_status_emoji[11] = {
                emoji_name: "palm_tree",
                emoji_code: "1f334",
                reaction_type: "unicode_emoji",
            };
        });
        const status = menu.querySelector(".personal-menu-status")!;
        expect(text_with_emoji(status)).toBe("🌴No status text");
        expect(labels(menu)[1]).toBe("Edit status");

        rendered.update((draft) => {
            draft.user_status_texts[11] = "Vacationing";
        });
        expect(text_with_emoji(menu.querySelector(".personal-menu-status")!)).toBe("🌴Vacationing");

        const clear = menu.querySelector<HTMLButtonElement>(".personal-menu-clear-status")!;
        expect(clear.getAttribute("aria-label")).toBe("Clear status");
        clear.click();
        expect(rendered.actions.calls).toEqual([
            [
                "update_user_status",
                {status_text: "", emoji_name: "", emoji_code: "", reaction_type: "unicode_emoji"},
            ],
        ]);

        rendered.update((draft) => {
            Reflect.deleteProperty(draft.user_status_texts, 11);
            Reflect.deleteProperty(draft.user_status_emoji, 11);
        });
        expect(menu.querySelector(".personal-menu-status")).toBeNull();
        expect(labels(menu)[0]).toBe("Set status");
    });

    it("logs out", () => {
        rendered = render_with_app(() => <PersonalMenu />);
        const menu = open_menu(rendered);
        [...menu.querySelectorAll<HTMLElement>(".navbar-menu-item")].at(-1)!.click();
        expect(rendered.actions.calls).toEqual([["log_out"]]);
    });

    it("moves between the items with the arrow keys, and closes on Tab", () => {
        rendered = render_with_app(() => <PersonalMenu />);
        const menu = open_menu(rendered);
        const items = [...menu.querySelectorAll<HTMLElement>(".navbar-menu-item")];
        const press = (key: string): KeyboardEvent => {
            const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true});
            document.activeElement!.dispatchEvent(event);
            return event;
        };
        expect(press("ArrowDown").defaultPrevented).toBe(true);
        expect(document.activeElement).toBe(items[1]);
        for (let index = 2; index <= items.length; index += 1) {
            press("ArrowDown");
        }
        expect(document.activeElement).toBe(items[0]);
        press("ArrowUp");
        expect(document.activeElement).toBe(items.at(-1));
        press("Home");
        expect(document.activeElement).toBe(items[0]);
        press("End");
        expect(document.activeElement).toBe(items.at(-1));
        expect(press("a").defaultPrevented).toBe(false);
        press("Tab");
        expect(is_popover_open(menu)).toBe(false);
    });

    it("opens under its button, at the button's right edge", () => {
        rendered = render_with_app(() => <PersonalMenu />);
        const menu = open_menu(rendered);
        expect(menu.style.top).toBe("6px");
        expect(menu.style.right).toBe("8px");
    });
});
