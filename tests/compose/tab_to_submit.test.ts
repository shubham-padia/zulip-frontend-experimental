// @vitest-environment jsdom

import {afterEach, expect, it} from "vitest";

import {handle_tab_to_submit} from "../../src/compose/tab_to_submit.ts";

afterEach(() => {
    document.body.replaceChildren();
});

function make_button(): HTMLButtonElement {
    const button = document.createElement("button");
    document.body.append(button);
    return button;
}

function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
    return new KeyboardEvent("keydown", {key, cancelable: true, ...init});
}

it("goes to the button that sends with Tab", () => {
    const button = make_button();
    const event = press("Tab");
    expect(handle_tab_to_submit(event, button)).toBe(true);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(button);
});

it("leaves other keys, and Tab without a button to go to, alone", () => {
    const button = make_button();
    expect(handle_tab_to_submit(press("Enter"), button)).toBe(false);
    for (const modifier of ["shiftKey", "ctrlKey", "metaKey", "altKey"]) {
        expect(handle_tab_to_submit(press("Tab", {[modifier]: true}), button)).toBe(false);
    }
    const event = press("Tab");
    expect(handle_tab_to_submit(event, undefined)).toBe(false);
    button.disabled = true;
    expect(handle_tab_to_submit(event, button)).toBe(false);
    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(document.body);
});
