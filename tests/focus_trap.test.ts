// @vitest-environment jsdom

import {afterEach, describe, expect, it, vi} from "vitest";

import {focusable_elements, install_dialog_focus_trap, trap_tab} from "../src/focus_trap.ts";

afterEach(() => {
    document.body.replaceChildren();
});

function make_container(html: string): HTMLElement {
    const container = document.createElement("div");
    container.setAttribute("role", "dialog");
    container.innerHTML = html;
    document.body.append(container);
    return container;
}

function press_tab(container: HTMLElement, shift = false): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {key: "Tab", shiftKey: shift, cancelable: true});
    const target =
        document.activeElement instanceof HTMLElement ? document.activeElement : container;
    target.addEventListener(
        "keydown",
        (event_) => {
            trap_tab(container, event_);
        },
        {once: true},
    );
    target.dispatchEvent(event);
    return event;
}

it("lists what Tab can reach", () => {
    const container = make_container(`
        <button id="a">A</button>
        <button id="disabled" disabled>B</button>
        <a id="no-href">C</a>
        <a id="link" href="#x">D</a>
        <input id="input" />
        <select id="select"></select>
        <textarea id="textarea"></textarea>
        <div id="skipped" tabindex="-1"></div>
        <div id="tabbable" tabindex="0"></div>
        <div hidden><button id="hidden">E</button></div>
    `);
    expect(focusable_elements(container).map((element) => element.id)).toEqual([
        "a",
        "link",
        "input",
        "select",
        "textarea",
        "tabbable",
    ]);
});

it("stops once in a group of radio buttons", () => {
    const container = make_container(`
        <input type="radio" name="theme" id="auto" />
        <input type="radio" name="theme" id="light" checked />
        <input type="radio" name="theme" id="dark" />
        <input type="radio" name="emoji" id="google" />
        <input type="radio" name="emoji" id="twitter" />
        <input type="radio" id="unnamed" />
    `);
    expect(focusable_elements(container).map((element) => element.id)).toEqual([
        "light",
        "google",
        "unnamed",
    ]);
});

it("cycles Tab and Shift+Tab inside the container", () => {
    const container = make_container(`
        <button id="first">First</button>
        <button id="middle">Middle</button>
        <button id="last">Last</button>
    `);
    document.querySelector<HTMLElement>("#last")!.focus();
    expect(press_tab(container).defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe("first");
    press_tab(container);
    expect(document.activeElement?.id).toBe("middle");
    press_tab(container, true);
    press_tab(container, true);
    expect(document.activeElement?.id).toBe("last");
});

it("skips controls that refuse focus", () => {
    const container = make_container(`
        <button id="first">First</button>
        <input id="unrendered" />
        <button id="last">Last</button>
    `);
    // A control in a closed popover is not rendered, so the browser
    // ignores focus() on it.
    vi.spyOn(document.querySelector<HTMLElement>("#unrendered")!, "focus").mockImplementation(
        () => undefined,
    );
    document.querySelector<HTMLElement>("#first")!.focus();
    press_tab(container);
    expect(document.activeElement?.id).toBe("last");
    press_tab(container, true);
    expect(document.activeElement?.id).toBe("first");
});

it("moves focus from the container itself to its first control", () => {
    const container = make_container(`<button id="first">First</button>`);
    container.tabIndex = -1;
    container.focus();
    press_tab(container);
    expect(document.activeElement?.id).toBe("first");
});

it("keeps focus put when nothing can take it", () => {
    const container = make_container(`<p>Nothing to focus</p>`);
    container.tabIndex = -1;
    container.focus();
    expect(press_tab(container).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(container);
});

it("leaves Tab to a dialog opened inside the container", () => {
    const container = make_container(`
        <button id="outer">Outer</button>
        <dialog open><button id="inner">Inner</button></dialog>
    `);
    document.querySelector<HTMLElement>("#inner")!.focus();
    expect(press_tab(container).defaultPrevented).toBe(false);
    expect(document.activeElement?.id).toBe("inner");
});

describe("install_dialog_focus_trap", () => {
    it("keeps Tab in the open dialog", () => {
        document.body.innerHTML = `
            <button id="page">Page</button>
            <dialog open><button id="first">First</button><button id="last">Last</button></dialog>
        `;
        const uninstall = install_dialog_focus_trap(document);
        document.querySelector<HTMLElement>("#last")!.focus();
        const event = new KeyboardEvent("keydown", {key: "Tab", bubbles: true, cancelable: true});
        document.activeElement!.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
        expect(document.activeElement?.id).toBe("first");

        // With the focus outside, Tab moves into the dialog.
        document.querySelector<HTMLElement>("#page")!.focus();
        document.activeElement!.dispatchEvent(
            new KeyboardEvent("keydown", {key: "Tab", bubbles: true, cancelable: true}),
        );
        expect(document.activeElement?.id).toBe("first");

        uninstall();
        document.querySelector<HTMLElement>("#last")!.focus();
        const after = new KeyboardEvent("keydown", {key: "Tab", bubbles: true, cancelable: true});
        document.activeElement!.dispatchEvent(after);
        expect(after.defaultPrevented).toBe(false);
    });

    it("leaves Tab alone without an open dialog", () => {
        document.body.innerHTML = `<button id="page">Page</button><dialog><button>X</button></dialog>`;
        const uninstall = install_dialog_focus_trap(document);
        const event = new KeyboardEvent("keydown", {key: "Tab", bubbles: true, cancelable: true});
        document.querySelector("#page")!.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
        uninstall();
    });
});
