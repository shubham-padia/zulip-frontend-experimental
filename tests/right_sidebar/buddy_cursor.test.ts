// @vitest-environment jsdom

import {createRoot, createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type {BuddyCursor} from "../../src/right_sidebar/buddy_cursor.ts";
import {create_buddy_cursor} from "../../src/right_sidebar/buddy_cursor.ts";

const scrolled_to: (string | undefined)[] = [];
let dispose: () => void;

beforeEach(() => {
    Element.prototype.scrollIntoView = function scroll_into_view() {
        scrolled_to.push(this instanceof HTMLElement ? this.dataset["userId"] : undefined);
    };
});

afterEach(() => {
    dispose();
    scrolled_to.length = 0;
    document.body.replaceChildren();
});

// A list of users 8, 11 and 12, where the rows up to the first
// `drawn` are on the page.
function setup(drawn = 3): {
    cursor: BuddyCursor;
    set_user_ids: (ids: number[]) => void;
    set_view_key: (key: string | undefined) => void;
    draw_row: ReturnType<typeof vi.fn>;
} {
    const [user_ids, set_user_ids] = createSignal([8, 11, 12]);
    const [view_key, set_view_key] = createSignal<string | undefined>(undefined);
    const list = document.createElement("ul");
    list.innerHTML = [8, 11, 12]
        .slice(0, drawn)
        .map((id) => `<li class="buddy-row" data-user-id="${id}"></li>`)
        .join("");
    document.body.append(list);
    const draw_row = vi.fn();
    const cursor = createRoot((dispose_root) => {
        dispose = dispose_root;
        return create_buddy_cursor({user_ids, view_key, draw_row, get_list: () => list});
    });
    flush();
    return {
        cursor,
        set_user_ids(ids) {
            set_user_ids(ids);
            flush();
        },
        set_view_key(key) {
            set_view_key(key);
            flush();
        },
        draw_row,
    };
}

function step(cursor: BuddyCursor, by: 1 | -1): number | undefined {
    cursor.step(by);
    flush();
    return cursor.highlighted_user_id();
}

describe("create_buddy_cursor", () => {
    it("shows at the first user, then moves and stops at the ends", () => {
        const {cursor, draw_row} = setup();
        expect(cursor.highlighted_user_id()).toBeUndefined();
        expect(cursor.highlighted_row()).toBeUndefined();
        expect(step(cursor, 1)).toBe(8);
        expect(step(cursor, 1)).toBe(11);
        expect(cursor.highlighted_row()?.dataset["userId"]).toBe("11");
        expect(step(cursor, 1)).toBe(12);
        expect(step(cursor, 1)).toBe(12);
        expect(step(cursor, -1)).toBe(11);
        expect(draw_row.mock.calls).toEqual([[0], [1], [2], [1]]);
        expect(scrolled_to).toEqual(["8", "11", "12", "11"]);
    });

    it("shows where it is before it moves", () => {
        const {cursor} = setup();
        cursor.reset();
        flush();
        expect(cursor.user_id()).toBe(8);
        expect(cursor.highlighted_user_id()).toBeUndefined();
        expect(step(cursor, 1)).toBe(8);
    });

    it("starts again when its user leaves the list", () => {
        const {cursor, set_user_ids} = setup();
        step(cursor, 1);
        step(cursor, 1);
        set_user_ids([8, 12]);
        expect(step(cursor, 1)).toBe(8);
        set_user_ids([]);
        expect(step(cursor, 1)).toBeUndefined();
    });

    it("has no row while the list does not draw it", () => {
        const {cursor} = setup(1);
        step(cursor, 1);
        expect(step(cursor, 1)).toBe(11);
        expect(cursor.highlighted_row()).toBeUndefined();
    });

    it("hides in another narrow, and can be removed", () => {
        const {cursor, set_view_key} = setup();
        step(cursor, 1);
        set_view_key("channel:9");
        expect(cursor.highlighted_user_id()).toBeUndefined();
        cursor.set_visible(true);
        flush();
        expect(cursor.highlighted_user_id()).toBe(8);
        cursor.remove();
        flush();
        expect(cursor.user_id()).toBeUndefined();
    });
});
