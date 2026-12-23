// @vitest-environment jsdom

import {afterEach, beforeAll, describe, expect, it, vi} from "vitest";

import {tab_into_view} from "../../src/views/view_tab_focus.ts";

let container: HTMLElement | undefined;

beforeAll(() => {
    // jsdom does not lay out, so it has no scrollIntoView.
    Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
    container?.remove();
    container = undefined;
});

function setup(rows: string): HTMLElement {
    const element = document.createElement("div");
    container = element;
    element.innerHTML = `
        <button data-nav-tool id="tool">Tool</button>
        <input type="text" data-nav-tool id="search">
        ${rows}
    `;
    document.body.append(element);
    return element;
}

const two_rows = `
    <div data-nav-row><a href="#a" data-nav-col id="r1a">a</a><button data-nav-col data-nav-default id="r1b">b</button></div>
    <div data-nav-row><a href="#c" data-nav-col id="r2a">c</a></div>
`;

function tab_from(target: Element, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {key: "Tab", bubbles: true, ...init});
    Object.defineProperty(event, "target", {value: target});
    return event;
}

describe("tab_into_view", () => {
    it("goes to the first row's default column with nothing focused", () => {
        const view = setup(two_rows);
        expect(tab_into_view(view, tab_from(document.body), "stay")).toBe(true);
        expect(document.activeElement?.id).toBe("r1b");
        view.querySelector<HTMLElement>("#r1b")!.blur();
        expect(document.activeElement).toBe(document.body);
        expect(tab_into_view(view, tab_from(document.body, {shiftKey: true}), "search")).toBe(true);
        expect(document.activeElement?.id).toBe("r1b");
    });

    it("leaves Tab to the browser from a focused element", () => {
        const view = setup(two_rows);
        const tool = view.querySelector<HTMLElement>("#tool")!;
        tool.focus();
        expect(tab_into_view(view, tab_from(tool), "stay")).toBe(false);
        expect(document.activeElement).toBe(tool);
    });

    it("skips rows in a collapsed section", () => {
        const view = setup(`
            <div inert><div data-nav-row><a href="#a" data-nav-col id="hidden">a</a></div></div>
            <div data-nav-row><a href="#b" data-nav-col id="shown">b</a></div>
        `);
        expect(tab_into_view(view, tab_from(document.body), "stay")).toBe(true);
        expect(document.activeElement?.id).toBe("shown");
    });

    it("with no rows, stays or goes to the search box", () => {
        const view = setup("");
        expect(tab_into_view(view, tab_from(document.body), "stay")).toBe(true);
        expect(document.activeElement).toBe(document.body);
        expect(tab_into_view(view, tab_from(document.body), "search")).toBe(true);
        expect(document.activeElement?.id).toBe("search");
    });
});
