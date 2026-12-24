// @vitest-environment jsdom

import {afterEach, beforeAll, describe, expect, it, vi} from "vitest";

import {
    focus_first_row,
    grid_key_of,
    handle_view_keydown,
    move_grid_focus,
    navigable_rows,
} from "../../src/views/grid_navigation.ts";

let container: HTMLElement | undefined;

beforeAll(() => {
    // jsdom does not lay out, so it has no scrollIntoView.
    Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
    container?.remove();
    container = undefined;
});

// Two tools above three rows; the second row is in a collapsed,
// inert section.
function setup(): HTMLElement {
    const element = document.createElement("div");
    container = element;
    element.innerHTML = `
        <button data-nav-tool id="tool">Tool</button>
        <input type="text" data-nav-tool id="search" value="ab">
        <div data-nav-row id="r1"><a href="#a" data-nav-col id="r1a">a</a><button data-nav-col data-nav-default id="r1b">b</button></div>
        <div inert><div data-nav-row id="r2"><a href="#c" data-nav-col id="r2a">c</a></div></div>
        <div data-nav-row id="r3"><a href="#d" data-nav-col id="r3a">d</a><button data-nav-col id="r3b">e</button></div>
    `;
    document.body.append(element);
    return element;
}

function focused(): string {
    return document.activeElement?.id ?? "";
}

function press(key: string, init: KeyboardEventInit = {}): boolean {
    const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true, ...init});
    const target = document.activeElement ?? document.body;
    Object.defineProperty(event, "target", {value: target});
    return handle_view_keydown(event, container!);
}

describe("grid_key_of", () => {
    function key_of(key: string, init: KeyboardEventInit = {}, target?: EventTarget): unknown {
        const event = new KeyboardEvent("keydown", {key, ...init});
        if (target !== undefined) {
            Object.defineProperty(event, "target", {value: target});
        }
        return grid_key_of(event);
    }

    it("reads arrows, page keys and vim keys", () => {
        expect(key_of("ArrowUp")).toBe("up");
        expect(key_of("ArrowDown")).toBe("down");
        expect(key_of("ArrowLeft")).toBe("left");
        expect(key_of("ArrowRight")).toBe("right");
        expect(key_of("k")).toBe("up");
        expect(key_of("j")).toBe("down");
        expect(key_of("h")).toBe("left");
        expect(key_of("l")).toBe("right");
        expect(key_of("PageUp")).toBe("page_up");
        expect(key_of("PageDown")).toBe("page_down");
        expect(key_of("x")).toBeUndefined();
    });

    it("takes the arrow keys with Shift, and the vim keys of other layouts", () => {
        expect(key_of("ArrowDown", {shiftKey: true})).toBe("down");
        expect(key_of("о", {code: "KeyJ"})).toBe("down");
        expect(key_of("д", {code: "KeyL"})).toBe("right");
    });

    it("ignores page and vim keys in a text field and keys with modifiers", () => {
        expect(key_of("j", {}, document.createElement("input"))).toBeUndefined();
        expect(key_of("PageDown", {}, document.createElement("input"))).toBeUndefined();
        expect(key_of("ArrowDown", {}, document.createElement("input"))).toBe("down");
        expect(
            key_of("ArrowDown", {shiftKey: true}, document.createElement("input")),
        ).toBeUndefined();
        expect(key_of("j", {ctrlKey: true})).toBeUndefined();
    });
});

describe("move_grid_focus", () => {
    it("skips inert rows", () => {
        expect(navigable_rows(setup()).map((row) => row.id)).toEqual(["r1", "r3"]);
    });

    it("starts at a row's default column", () => {
        setup();
        focus_first_row(container!);
        expect(focused()).toBe("r1b");
        focus_first_row(container!, "#r3");
        expect(focused()).toBe("r3a");
        focus_first_row(container!, ".nothing");
        expect(focused()).toBe("r1b");
    });

    it("moves between rows, keeping the column, and wraps along a row", () => {
        setup();
        focus_first_row(container!);
        expect(move_grid_focus(container!, "down")).toBe(true);
        expect(focused()).toBe("r3b");
        expect(move_grid_focus(container!, "down")).toBe(true);
        expect(focused()).toBe("r3b");
        expect(move_grid_focus(container!, "right")).toBe(true);
        expect(focused()).toBe("r3a");
        expect(move_grid_focus(container!, "left")).toBe(true);
        expect(focused()).toBe("r3b");
        expect(move_grid_focus(container!, "up")).toBe(true);
        expect(focused()).toBe("r1b");
        expect(move_grid_focus(container!, "up")).toBe(false);
    });

    it("moves by a page of rows with Page Up and Page Down", () => {
        setup();
        const rows = ["r4", "r5", "r6"].map((id) => {
            const row = document.createElement("div");
            row.dataset["navRow"] = "";
            row.id = id;
            row.innerHTML = `<a href="#${id}" data-nav-col id="${id}a">x</a><button data-nav-col id="${id}b">y</button>`;
            container!.append(row);
            return row;
        });
        // Rows 30px apart, in a page 60px high.
        for (const [index, row] of [
            document.querySelector<HTMLElement>("#r1")!,
            document.querySelector<HTMLElement>("#r3")!,
            ...rows,
        ].entries()) {
            vi.spyOn(row, "getBoundingClientRect").mockReturnValue(
                DOMRect.fromRect({y: index * 30, height: 30}),
            );
        }
        vi.spyOn(container!, "clientHeight", "get").mockReturnValue(60);
        focus_first_row(container!);
        expect(move_grid_focus(container!, "page_down")).toBe(true);
        expect(focused()).toBe("r4b");
        expect(move_grid_focus(container!, "page_down")).toBe(true);
        expect(focused()).toBe("r6b");
        expect(move_grid_focus(container!, "page_down")).toBe(true);
        expect(focused()).toBe("r6b");
        expect(move_grid_focus(container!, "page_up")).toBe(true);
        expect(focused()).toBe("r4b");
        expect(move_grid_focus(container!, "page_up")).toBe(true);
        expect(move_grid_focus(container!, "page_up")).toBe(true);
        expect(focused()).toBe("r1b");
    });

    it("skips the columns a narrow screen hides", () => {
        setup();
        for (const id of ["r1a", "r3a"]) {
            Object.assign(document.querySelector<HTMLElement>(`#${id}`)!, {
                checkVisibility: () => false,
            });
        }
        document.querySelector<HTMLElement>("#r3b")!.focus();
        expect(move_grid_focus(container!, "left")).toBe(true);
        expect(focused()).toBe("r3b");
        expect(move_grid_focus(container!, "up")).toBe(true);
        expect(focused()).toBe("r1b");
    });

    it("does nothing outside the rows", () => {
        setup();
        document.querySelector<HTMLElement>("#tool")!.focus();
        expect(move_grid_focus(container!, "down")).toBe(false);
    });
});

describe("handle_view_keydown", () => {
    it("moves between the tools, leaving the search box at its ends", () => {
        setup();
        const search = document.querySelector<HTMLInputElement>("#search")!;
        document.querySelector<HTMLElement>("#tool")!.focus();
        expect(press("ArrowRight")).toBe(true);
        expect(focused()).toBe("search");
        search.setSelectionRange(1, 1);
        expect(press("ArrowRight")).toBe(false);
        expect(press("ArrowLeft")).toBe(false);
        search.setSelectionRange(2, 2);
        expect(press("ArrowRight")).toBe(true);
        expect(focused()).toBe("tool");
        expect(press("ArrowLeft")).toBe(true);
        expect(focused()).toBe("search");
        search.setSelectionRange(0, 0);
        expect(press("ArrowLeft")).toBe(true);
        expect(focused()).toBe("tool");
        expect(press("Enter")).toBe(false);
    });

    it("goes down from the tools, and back up to the search box", () => {
        setup();
        document.querySelector<HTMLElement>("#tool")!.focus();
        expect(press("ArrowDown")).toBe(true);
        expect(focused()).toBe("r1b");
        expect(press("ArrowUp")).toBe(true);
        expect(focused()).toBe("search");
        document.querySelector<HTMLElement>("#r1a")!.focus();
        const event = new KeyboardEvent("keydown", {key: "ArrowUp", cancelable: true});
        Object.defineProperty(event, "target", {value: document.activeElement});
        expect(handle_view_keydown(event, container!, {up_to: "#tool"})).toBe(true);
        expect(focused()).toBe("tool");
        document.querySelector<HTMLElement>("#search")!.focus();
        expect(press("Escape")).toBe(true);
        expect(focused()).toBe("r1b");
        expect(press("j")).toBe(true);
        expect(focused()).toBe("r3b");
    });

    it("opens a row's link with Shift+Enter as with Enter", () => {
        setup();
        const link = document.querySelector<HTMLAnchorElement>("[data-nav-row] a")!;
        const on_click = vi.fn();
        link.addEventListener("click", on_click);
        link.focus();
        const event = new KeyboardEvent("keydown", {
            key: "Enter",
            shiftKey: true,
            cancelable: true,
        });
        Object.defineProperty(event, "target", {value: link});
        expect(handle_view_keydown(event, container!)).toBe(true);
        expect(event.defaultPrevented).toBe(true);
        expect(on_click).toHaveBeenCalledOnce();
        // The browser opens the link.
        expect(press("Enter")).toBe(false);
        expect(on_click).toHaveBeenCalledOnce();
    });

    it("leaves keys in a menu and outside rows alone", () => {
        setup();
        const menu = document.createElement("div");
        menu.setAttribute("popover", "auto");
        const item = document.createElement("button");
        menu.append(item);
        container!.append(menu);
        item.focus();
        expect(press("ArrowDown")).toBe(false);
        const outside = document.createElement("button");
        container!.append(outside);
        outside.focus();
        expect(press("ArrowDown")).toBe(false);
    });
});
