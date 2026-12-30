// @vitest-environment jsdom

import {beforeAll, expect, it, vi} from "vitest";

import {
    install_keyboard_used,
    is_keyboard_used,
    shows_focus,
    was_focus_moved_by_key,
    was_pointer_used,
} from "../src/keyboard_used.ts";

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
    expect(was_focus_moved_by_key()).toBe(true);
    expect(is_keyboard_used()).toBe(true);
    document.dispatchEvent(new PointerEvent("pointerdown"));
    expect(root.classList.contains("keyboard-used")).toBe(false);
    expect(was_pointer_used()).toBe(true);
    expect(is_keyboard_used()).toBe(false);
    expect(was_focus_moved_by_key()).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape"}));
    expect(was_focus_moved_by_key()).toBe(false);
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

it("shows the focus that a key makes the app move", () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    install_keyboard_used(document);
    const button = document.createElement("button");
    document.body.append(button);
    document.dispatchEvent(new PointerEvent("pointerdown"));
    button.focus({preventScroll: true});
    expect(focus).toHaveBeenLastCalledWith({preventScroll: true});
    document.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown"}));
    button.focus({preventScroll: true});
    expect(focus).toHaveBeenLastCalledWith({focusVisible: true, preventScroll: true});
    expect(document.activeElement).toBe(button);
});

it("knows shown focus where the browser marks it wrongly", () => {
    const button = document.createElement("button");
    const matches = vi.spyOn(button, "matches").mockReturnValue(true);
    document.dispatchEvent(new PointerEvent("pointerdown"));
    expect(shows_focus(button)).toBe(false);
    matches.mockReturnValue(false);
    document.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown"}));
    expect(shows_focus(button)).toBe(true);
});
