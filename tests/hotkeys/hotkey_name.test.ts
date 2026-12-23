import {describe, expect, it} from "vitest";

import {hotkey_name} from "../../src/hotkeys/hotkey_name.ts";
import type {KeyboardEventKeys} from "../../src/hotkeys/hotkey_name.ts";

function keys(
    key: string,
    code: string,
    modifiers: Partial<KeyboardEventKeys> = {},
): KeyboardEventKeys {
    return {
        key,
        code,
        shiftKey: false,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        ...modifiers,
    };
}

describe("hotkey_name", () => {
    it("names letters in upper case, with Shift as a prefix", () => {
        expect(hotkey_name(keys("r", "KeyR"), false)).toBe("R");
        expect(hotkey_name(keys("R", "KeyR", {shiftKey: true}), false)).toBe("Shift+R");
        // Caps Lock does not change the shortcut.
        expect(hotkey_name(keys("R", "KeyR"), false)).toBe("R");
    });

    it("names named keys as the browser does", () => {
        expect(hotkey_name(keys("ArrowDown", "ArrowDown"), false)).toBe("ArrowDown");
        expect(hotkey_name(keys("Escape", "Escape"), false)).toBe("Escape");
        expect(hotkey_name(keys(" ", "Space"), false)).toBe(" ");
    });

    it("ignores Shift alone for the arrow keys and Enter", () => {
        const shift = {shiftKey: true};
        expect(hotkey_name(keys("Enter", "Enter", shift), false)).toBe("Enter");
        expect(hotkey_name(keys("ArrowUp", "ArrowUp", shift), false)).toBe("ArrowUp");
        expect(hotkey_name(keys("Tab", "Tab", shift), false)).toBe("Shift+Tab");
        expect(hotkey_name(keys("Enter", "Enter", {...shift, ctrlKey: true}), false)).toBe(
            "Ctrl+Shift+Enter",
        );
    });

    it("ignores Shift for characters that need it", () => {
        expect(hotkey_name(keys("?", "Slash", {shiftKey: true}), false)).toBe("?");
        expect(hotkey_name(keys("@", "Digit2", {shiftKey: true}), false)).toBe("@");
    });

    it("prefixes modifiers in Zulip's order", () => {
        expect(hotkey_name(keys("p", "KeyP", {altKey: true}), false)).toBe("Alt+P");
        expect(
            hotkey_name(keys("k", "KeyK", {ctrlKey: true, altKey: true, shiftKey: true}), false),
        ).toBe("Ctrl+Alt+Shift+K");
        expect(hotkey_name(keys("k", "KeyK", {metaKey: true}), true)).toBe("Cmd+K");
    });

    it("leaves out Cmd off a Mac, and Ctrl on one, except Ctrl+[", () => {
        expect(hotkey_name(keys("k", "KeyK", {metaKey: true}), false)).toBeUndefined();
        expect(hotkey_name(keys("k", "KeyK", {ctrlKey: true}), true)).toBeUndefined();
        expect(hotkey_name(keys("[", "BracketLeft", {ctrlKey: true}), true)).toBe("Ctrl+[");
    });

    it("uses the QWERTY key of layouts that type other letters", () => {
        expect(hotkey_name(keys("о", "KeyJ"), false)).toBe("J");
        expect(hotkey_name(keys("О", "KeyJ", {shiftKey: true}), false)).toBe("Shift+J");
        expect(hotkey_name(keys("é", "Digit2"), false)).toBeUndefined();
    });

    it("uses the physical key for Cmd+Shift on a Mac", () => {
        expect(hotkey_name(keys("2", "Digit2", {metaKey: true, shiftKey: true}), true)).toBe(
            "Cmd+@",
        );
    });
});
