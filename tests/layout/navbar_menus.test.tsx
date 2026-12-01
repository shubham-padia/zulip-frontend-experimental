import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {keyboard_shortcuts_overlay} from "../../src/hotkeys/keyboard_shortcuts.tsx";
import {GearMenu, HelpMenu} from "../../src/layout/navbar_menus.tsx";
import {is_popover_open, stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_popover_api();
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

function open_menu(app: RenderedApp, menu_class: string): HTMLElement {
    const menu = app.container.querySelector<HTMLElement>(`.${menu_class}`)!;
    menu.showPopover();
    flush();
    return menu;
}

function links(menu: HTMLElement): {label: string | null; href: string | null}[] {
    return [...menu.querySelectorAll<HTMLAnchorElement>("a.navbar-menu-item")].map((link) => {
        // Server pages open in a new tab, without access to this one.
        expect(link.target).toBe("_blank");
        expect(link.rel).toBe("noopener noreferrer");
        return {label: link.textContent, href: link.getAttribute("href")};
    });
}

describe("HelpMenu", () => {
    it("links to the server's help center", () => {
        rendered = render_with_app(() => <HelpMenu />);
        const button = rendered.container.querySelector(".help-menu-button")!;
        expect(button.getAttribute("aria-label")).toBe("Help menu");
        const menu = open_menu(rendered, "help-menu");
        expect(links(menu)).toEqual([{label: "Help center", href: "http://localhost:9991/help/"}]);
        menu.querySelector<HTMLElement>(".navbar-menu-item")!.click();
        expect(is_popover_open(menu)).toBe(false);
    });

    it("opens the keyboard shortcuts", () => {
        const app = render_with_app(() => <HelpMenu />);
        rendered = app;
        const menu = open_menu(app, "help-menu");
        const item = menu.querySelector<HTMLButtonElement>("button.navbar-menu-item")!;
        expect(item.textContent).toBe("Keyboard shortcuts");
        item.click();
        flush();
        expect(keyboard_shortcuts_overlay(app.state).is_open()).toBe(true);
        expect(is_popover_open(menu)).toBe(false);
    });
});

describe("GearMenu", () => {
    it("opens with g, and closes with g in it", () => {
        rendered = render_with_app(() => <GearMenu />);
        const menu = rendered.container.querySelector<HTMLElement>(".gear-menu")!;
        const press = (target: Element): KeyboardEvent => {
            const event = new KeyboardEvent("keydown", {
                key: "g",
                bubbles: true,
                cancelable: true,
            });
            target.dispatchEvent(event);
            flush();
            return event;
        };
        expect(press(document.body).defaultPrevented).toBe(true);
        expect(is_popover_open(menu)).toBe(true);
        expect(menu.contains(document.activeElement)).toBe(true);
        press(document.activeElement!);
        expect(is_popover_open(menu)).toBe(false);
        expect(document.activeElement).toBe(rendered.container.querySelector(".gear-menu-button"));
    });

    it("names the organization and links to the server's pages", () => {
        rendered = render_with_app(() => <GearMenu />);
        const button = rendered.container.querySelector(".gear-menu-button")!;
        expect(button.getAttribute("aria-label")).toBe("Main menu");
        const menu = open_menu(rendered, "gear-menu");
        expect(menu.querySelector(".gear-menu-realm-name")!.textContent).toBe("Zulip Dev");
        expect(menu.querySelector(".gear-menu-realm-url")!.textContent).toBe(
            "http://localhost:9991",
        );
        expect(links(menu)).toEqual([
            {label: "Desktop & mobile apps", href: "https://zulip.com/apps/"},
            {label: "Integrations", href: "http://localhost:9991/integrations/"},
            {label: "API documentation", href: "http://localhost:9991/api/"},
        ]);

        rendered.update((draft) => {
            draft.realm.realm_name = "Zulip Community";
        });
        expect(menu.querySelector(".gear-menu-realm-name")!.textContent).toBe("Zulip Community");
    });
});
