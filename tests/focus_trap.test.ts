import {afterEach, expect, it} from "vitest";

import {focusable_elements, trap_tab} from "../src/focus_trap.ts";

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
