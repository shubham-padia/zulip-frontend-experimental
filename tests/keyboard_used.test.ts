// @vitest-environment jsdom

import {expect, it} from "vitest";

import {install_keyboard_used, was_pointer_used} from "../src/keyboard_used.ts";

it("says whether the last thing pressed was a key", () => {
    install_keyboard_used(document);
    const root = document.documentElement;
    expect(root.classList.contains("keyboard-used")).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", {key: "Shift"}));
    expect(root.classList.contains("keyboard-used")).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", {key: "Tab"}));
    expect(root.classList.contains("keyboard-used")).toBe(true);
    expect(was_pointer_used()).toBe(false);
    document.dispatchEvent(new PointerEvent("pointerdown"));
    expect(root.classList.contains("keyboard-used")).toBe(false);
    expect(was_pointer_used()).toBe(true);
});
