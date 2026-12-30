// @vitest-environment jsdom

import {beforeAll, expect, it} from "vitest";

import {install_keyboard_used, is_keyboard_used, was_pointer_used} from "../src/keyboard_used.ts";

beforeAll(() => {
    install_keyboard_used(document);
});

it("says whether the last thing pressed was a key", () => {
    const root = document.documentElement;
    expect(root.classList.contains("keyboard-used")).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", {key: "Shift"}));
    expect(root.classList.contains("keyboard-used")).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", {key: "Tab"}));
    expect(root.classList.contains("keyboard-used")).toBe(true);
    expect(was_pointer_used()).toBe(false);
    expect(is_keyboard_used()).toBe(true);
    document.dispatchEvent(new PointerEvent("pointerdown"));
    expect(root.classList.contains("keyboard-used")).toBe(false);
    expect(was_pointer_used()).toBe(true);
    expect(is_keyboard_used()).toBe(false);
});

it("knows that a key in the browser's own bars moved the focus into the page", () => {
    const [clicked, other] = [document.createElement("button"), document.createElement("button")];
    document.body.append(clicked, other);
    document.dispatchEvent(new PointerEvent("pointerdown"));
    clicked.focus();
    // Another window was in front for a while.
    window.dispatchEvent(new Event("blur"));
    clicked.dispatchEvent(new FocusEvent("focusin", {bubbles: true}));
    other.focus();
    expect(was_pointer_used()).toBe(true);
    // A click on another place brings the window back.
    window.dispatchEvent(new Event("blur"));
    document.dispatchEvent(new PointerEvent("pointerdown"));
    clicked.focus();
    expect(was_pointer_used()).toBe(true);

    window.dispatchEvent(new Event("blur"));
    other.focus();
    expect(was_pointer_used()).toBe(false);
});
