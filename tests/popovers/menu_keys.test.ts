// @vitest-environment jsdom

import {afterEach, describe, expect, it} from "vitest";

import {menu_focus_key, move_menu_focus} from "../../src/popovers/menu_keys.ts";

afterEach(() => {
    document.body.replaceChildren();
});

function make_items(): HTMLElement[] {
    const items = ["one", "two", "three"].map((name) => {
        const item = document.createElement("button");
        item.textContent = name;
        return item;
    });
    document.body.append(...items);
    return items;
}

const focused = (): string | null => document.activeElement!.textContent;

describe("menu_focus_key", () => {
    it("takes J and K for down and up, without modifiers", () => {
        expect(menu_focus_key(new KeyboardEvent("keydown", {key: "j"}))).toBe("ArrowDown");
        expect(menu_focus_key(new KeyboardEvent("keydown", {key: "K"}))).toBe("ArrowUp");
        expect(menu_focus_key(new KeyboardEvent("keydown", {key: "k", ctrlKey: true}))).toBe("k");
        expect(menu_focus_key(new KeyboardEvent("keydown", {key: "Home"}))).toBe("Home");
        // J on a Russian keyboard.
        expect(menu_focus_key(new KeyboardEvent("keydown", {key: "о", code: "KeyJ"}))).toBe(
            "ArrowDown",
        );
    });
});

describe("move_menu_focus", () => {
    it("moves through the items, wrapping around", () => {
        const items = make_items();
        for (const [key, expected] of [
            ["ArrowDown", "one"],
            ["ArrowDown", "two"],
            ["End", "three"],
            ["ArrowDown", "one"],
            ["ArrowUp", "three"],
            ["ArrowUp", "two"],
            ["Home", "one"],
        ] as const) {
            expect(move_menu_focus(items, key)).toBe(true);
            expect(focused()).toBe(expected);
        }
    });

    it("starts at the first or last item from a focus the user has not seen", () => {
        const items = make_items();
        items[0]!.focus();
        move_menu_focus(items, "ArrowDown", true);
        expect(focused()).toBe("one");
        move_menu_focus(items, "ArrowUp", true);
        expect(focused()).toBe("three");
    });

    it("leaves other keys, and menus without items, alone", () => {
        expect(move_menu_focus(make_items(), "Enter")).toBe(false);
        expect(move_menu_focus([], "ArrowDown")).toBe(false);
    });
});
