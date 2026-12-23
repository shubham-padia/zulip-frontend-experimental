// @vitest-environment jsdom

import {afterEach, expect, it} from "vitest";

import {install_steady_moves} from "../src/steady_moves.ts";

afterEach(() => {
    document.body.replaceChildren();
    Reflect.deleteProperty(Element.prototype, "moveBefore");
});

// A list whose rows move as in Chrome, which scrolls to the focused
// element that it moves.
function make_list(): {list: HTMLElement; first: HTMLElement; second: HTMLElement} {
    const list = document.createElement("div");
    const first = document.createElement("button");
    const second = document.createElement("button");
    list.append(first, second);
    document.body.append(list);
    list.scrollTo = (options?: ScrollToOptions | number) => {
        if (typeof options === "object") {
            list.scrollTop = options.top ?? 0;
        }
    };
    Object.defineProperty(Element.prototype, "moveBefore", {
        configurable: true,
        writable: true,
        value(this: Element, node: Node, child: Node | null) {
            this.insertBefore(node, child);
            list.scrollTop = 0;
        },
    });
    return {list, first, second};
}

it("keeps the place of a list whose focused row moves", () => {
    const {list, first, second} = make_list();
    install_steady_moves(window);
    list.scrollTop = 50;
    second.focus();
    list.moveBefore(second, first);
    expect([...list.children]).toEqual([second, first]);
    expect(list.scrollTop).toBe(50);
});

it("leaves the scrolling of other moves to the browser", () => {
    const {list, first, second} = make_list();
    install_steady_moves(window);
    list.scrollTop = 50;
    first.focus();
    list.moveBefore(second, first);
    expect(list.scrollTop).toBe(0);
});

it("does nothing in browsers without moveBefore", () => {
    install_steady_moves(window);
    expect("moveBefore" in Element.prototype).toBe(false);
});
