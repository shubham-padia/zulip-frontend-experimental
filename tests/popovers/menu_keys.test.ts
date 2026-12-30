// @vitest-environment jsdom

import {afterEach, describe, expect, it} from "vitest";

import {
    menu_focus_key,
    move_menu_focus,
    move_menu_grid_focus,
} from "../../src/popovers/menu_keys.ts";

afterEach(() => {
    document.body.replaceChildren();
    document.documentElement.dir = "";
});

function make_items(names = ["one", "two", "three"]): HTMLElement[] {
    const items = names.map((name) => {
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

describe("move_menu_grid_focus", () => {
    // Two rows of three, and one more.
    const names = ["a1", "a2", "a3", "b1", "b2", "b3", "c1"];

    function expect_moves(items: HTMLElement[], moves: [string, string][]): void {
        for (const [key, expected] of moves) {
            expect(move_menu_grid_focus(items, key, 3)).toBe(true);
            expect(focused()).toBe(expected);
        }
    }

    it("moves along and between the rows, wrapping around", () => {
        expect_moves(make_items(names), [
            ["ArrowDown", "a1"],
            ["ArrowRight", "a2"],
            ["ArrowDown", "b2"],
            ["ArrowRight", "b3"],
            ["ArrowRight", "c1"],
            ["ArrowRight", "a1"],
            ["ArrowLeft", "c1"],
            ["ArrowDown", "a1"],
            ["ArrowUp", "c1"],
            ["ArrowUp", "b1"],
            ["Home", "a1"],
            ["End", "c1"],
        ]);
    });

    it("goes to the last item where the last row is too short", () => {
        const items = make_items(names);
        items[4]!.focus();
        expect_moves(items, [["ArrowDown", "c1"]]);
        items[2]!.focus();
        expect_moves(items, [["ArrowUp", "c1"]]);
    });

    it("follows the reading direction", () => {
        document.documentElement.dir = "rtl";
        const items = make_items(names);
        items[1]!.focus();
        expect_moves(items, [
            ["ArrowLeft", "a3"],
            ["ArrowRight", "a2"],
        ]);
    });

    it("starts at the first or last item from a focus the user has not seen", () => {
        const items = make_items(names);
        items[0]!.focus();
        move_menu_grid_focus(items, "ArrowRight", 3, true);
        expect(focused()).toBe("a1");
        move_menu_grid_focus(items, "ArrowUp", 3, true);
        expect(focused()).toBe("c1");
        expect(move_menu_grid_focus(items, "Enter", 3)).toBe(false);
    });
});
