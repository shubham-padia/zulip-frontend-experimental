// @vitest-environment jsdom

import {expect, it, vi} from "vitest";

import {
    install_keyboard_used,
    is_keyboard_used,
    shows_focus,
    was_pointer_used,
} from "../src/keyboard_used.ts";

it("says whether the last thing pressed was a key", () => {
    install_keyboard_used(document);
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

it("knows shown focus where the browser does not mark it", () => {
    const button = document.createElement("button");
    vi.spyOn(button, "matches").mockReturnValue(false);
    document.dispatchEvent(new PointerEvent("pointerdown"));
    expect(shows_focus(button)).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown"}));
    expect(shows_focus(button)).toBe(true);
});
