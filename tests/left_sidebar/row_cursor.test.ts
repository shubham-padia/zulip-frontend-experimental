// @vitest-environment jsdom

import {afterEach, beforeEach, expect, it, vi} from "vitest";

import type {RowCursor} from "../../src/left_sidebar/row_cursor.ts";
import {create_row_cursor} from "../../src/left_sidebar/row_cursor.ts";

// As zulip/zulip's web/tests/list_cursor.test.cjs, with the keys of
// the filter above the list.

const scroll_into_view = vi.fn();

beforeEach(() => {
    Element.prototype.scrollIntoView = scroll_into_view;
    document.body.innerHTML = ["inbox", "denmark", "verona"]
        .map((id) => `<a class="row" id="${id}" href="#${id}"></a>`)
        .join("");
});

afterEach(() => {
    document.body.replaceChildren();
});

function setup(): {cursor: RowCursor; open: ReturnType<typeof vi.fn>} {
    const open = vi.fn();
    const cursor = create_row_cursor({
        rows: () => [...document.querySelectorAll<HTMLElement>(".row")],
        first_row: (rows) => rows[0],
        open,
        scroll_to: "nearest",
    });
    return {cursor, open};
}

// The row that shows the cursor.
function shown(): string | undefined {
    return document.querySelector("[data-row-cursor]")?.id;
}

function press(cursor: RowCursor, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {key, cancelable: true, ...init});
    expect(cursor.handle_key(event)).toBe(event.defaultPrevented);
    return event;
}

it("shows at the first row, then moves and stops at the ends", () => {
    const {cursor} = setup();
    cursor.reset(false);
    expect(shown()).toBeUndefined();
    press(cursor, "ArrowDown");
    expect(shown()).toBe("inbox");
    press(cursor, "ArrowUp");
    expect(shown()).toBe("inbox");
    press(cursor, "ArrowDown");
    press(cursor, "ArrowDown");
    expect(shown()).toBe("verona");
    press(cursor, "ArrowDown");
    expect(shown()).toBe("verona");
    expect(document.querySelectorAll("[data-row-cursor]")).toHaveLength(1);
    expect(scroll_into_view).toHaveBeenLastCalledWith({block: "nearest"});
    cursor.clear();
    expect(shown()).toBeUndefined();
    cursor.reset(true);
    expect(shown()).toBe("inbox");
});

it("opens its row with Enter, also before it shows", () => {
    const {cursor, open} = setup();
    press(cursor, "Enter");
    expect(open).toHaveBeenLastCalledWith(document.querySelector("#inbox"));
    press(cursor, "ArrowDown");
    press(cursor, "ArrowDown");
    press(cursor, "Enter");
    expect(open).toHaveBeenLastCalledWith(document.querySelector("#denmark"));
});

it("moves the focus to its row with Tab once it shows", () => {
    const {cursor} = setup();
    expect(press(cursor, "Tab").defaultPrevented).toBe(false);
    press(cursor, "ArrowDown");
    expect(press(cursor, "Tab", {shiftKey: true}).defaultPrevented).toBe(false);
    expect(press(cursor, "Tab").defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe("inbox");
});

it("goes back to the first row when the list loses its own", () => {
    const {cursor, open} = setup();
    cursor.reset(true);
    press(cursor, "ArrowDown");
    document.querySelector("#denmark")!.remove();
    press(cursor, "Enter");
    expect(open).toHaveBeenLastCalledWith(document.querySelector("#inbox"));
});

it("has nowhere to go in an empty list", () => {
    const {cursor, open} = setup();
    document.body.replaceChildren();
    press(cursor, "ArrowDown");
    press(cursor, "ArrowDown");
    press(cursor, "Enter");
    expect(open).not.toHaveBeenCalled();
    expect(press(cursor, "Tab").defaultPrevented).toBe(false);
});

it("leaves other keys alone", () => {
    const {cursor} = setup();
    press(cursor, "ArrowDown");
    for (const [key, init] of [
        ["a", {}],
        ["ArrowDown", {altKey: true}],
        ["ArrowDown", {ctrlKey: true}],
        ["ArrowDown", {metaKey: true}],
        // Choosing a word of an input method.
        ["ArrowDown", {isComposing: true}],
    ] as const) {
        expect(press(cursor, key, init).defaultPrevented).toBe(false);
    }
    expect(shown()).toBe("inbox");
});
