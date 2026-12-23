// @vitest-environment jsdom

import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {install_mouse_drag} from "../src/mouse_drag.ts";

let uninstall: () => void;
beforeEach(() => {
    uninstall = install_mouse_drag(document);
});
afterEach(() => {
    uninstall();
    document.getSelection()?.removeAllRanges();
    document.body.replaceChildren();
});

function make_link(attributes: Record<string, string>): {
    link: HTMLAnchorElement;
    on_click: ReturnType<typeof vi.fn>;
} {
    const link = document.createElement("a");
    link.href = "#narrow";
    link.textContent = "lunch";
    for (const [name, value] of Object.entries(attributes)) {
        link.setAttribute(name, value);
    }
    const on_click = vi.fn();
    link.addEventListener("click", on_click);
    document.body.append(link);
    return {link, on_click};
}

function drag(element: Element, distance: number, detail = 1): MouseEvent {
    element.dispatchEvent(new MouseEvent("pointerdown", {bubbles: true, clientX: 10}));
    const click = new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        clientX: 10 + distance,
        detail,
    });
    element.dispatchEvent(click);
    return click;
}

it("does not follow a link that the mouse is dragged over", () => {
    const {link, on_click} = make_link({class: "text-selectable-link"});
    expect(drag(link, 30).defaultPrevented).toBe(true);
    expect(on_click).not.toHaveBeenCalled();
    // A short drag is a click, unless it selected text.
    expect(drag(link, 5).defaultPrevented).toBe(false);
    expect(on_click).toHaveBeenCalledTimes(1);
    document.getSelection()!.selectAllChildren(link);
    expect(drag(link, 5).defaultPrevented).toBe(true);
    expect(drag(link, 1).defaultPrevented).toBe(false);
});

it("leaves the keyboard and other links alone", () => {
    const {link, on_click} = make_link({class: "text-selectable-link"});
    drag(link, 30, 0);
    expect(on_click).toHaveBeenCalledTimes(1);
    const other = make_link({});
    expect(drag(other.link, 30).defaultPrevented).toBe(false);
    expect(other.on_click).toHaveBeenCalledTimes(1);
});
