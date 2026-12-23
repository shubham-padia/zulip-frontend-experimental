import {describe, expect, it} from "vitest";

import {
    adjacent_message_id,
    amount_to_paginate,
    autoscroll_distance,
    closest_message_id,
    feed_selection,
    is_long_message,
    passed_message_ids,
    recenter_scroll_delta,
    selection_in_view,
    uncovering_scroll_delta,
    updated_selection,
} from "../../src/message_feed/message_selection.ts";
import {make_app_state} from "../fixtures/app_state.ts";

const area = {top: 100, bottom: 800};

describe("closest_message_id", () => {
    it("finds the nearest id, preferring the later one in a tie", () => {
        expect(closest_message_id([10, 20, 30], 22)).toBe(20);
        expect(closest_message_id([10, 20, 30], 25)).toBe(30);
        expect(closest_message_id([10, 20, 30], 99)).toBe(30);
        expect(closest_message_id([], 5)).toBeUndefined();
    });
});

describe("adjacent_message_id", () => {
    it("moves one message, stopping at the ends", () => {
        const ids = [10, 20, 20.01];
        expect(adjacent_message_id(ids, 20, 1)).toBe(20.01);
        expect(adjacent_message_id(ids, 20, -1)).toBe(10);
        expect(adjacent_message_id(ids, 20.01, 1)).toBeUndefined();
        expect(adjacent_message_id(ids, 10, -1)).toBeUndefined();
        expect(adjacent_message_id(ids, 15, 1)).toBeUndefined();
    });
});

describe("passed_message_ids", () => {
    const ids = [10, 20, 30, 40];

    it("reads the messages passed going down", () => {
        expect(passed_message_ids(ids, 10, 30)).toEqual([10, 20]);
        expect(passed_message_ids(ids, 20, 30)).toEqual([20]);
    });

    it("reads the last message once the selection reaches it", () => {
        expect(passed_message_ids(ids, 20, 40)).toEqual([20, 30, 40]);
    });

    it("reads nothing going up, staying, or with no earlier selection", () => {
        expect(passed_message_ids(ids, 30, 10)).toEqual([]);
        expect(passed_message_ids(ids, 30, 30)).toEqual([]);
        expect(passed_message_ids(ids, undefined, 40)).toEqual([]);
    });
});

describe("updated_selection", () => {
    it("selects the newest message of a feed that gets its first messages", () => {
        expect(updated_selection([], undefined)).toBeUndefined();
        expect(updated_selection([10, 20], undefined)).toBe(20);
    });

    it("keeps the selection, or moves to the closest message when it goes", () => {
        expect(updated_selection([5, 10, 20, 30], 20)).toBe(20);
        expect(updated_selection([10, 30], 20)).toBe(30);
        expect(updated_selection([], 20)).toBeUndefined();
    });
});

describe("is_long_message", () => {
    it("is true for messages at least half the visible height", () => {
        expect(is_long_message({top: 0, height: 350}, area)).toBe(true);
        expect(is_long_message({top: 0, height: 349}, area)).toBe(false);
    });
});

describe("uncovering_scroll_delta", () => {
    it("shows a row that the compose box covers, unless it fills the screen", () => {
        expect(uncovering_scroll_delta({top: 100, height: 50}, area)).toBe(0);
        const {bottom} = area;
        expect(uncovering_scroll_delta({top: bottom - 30, height: 50}, area)).toBe(40);
        expect(uncovering_scroll_delta({top: bottom - 30, height: 690}, area)).toBe(0);
    });
});

describe("recenter_scroll_delta", () => {
    it("leaves a message in view alone", () => {
        expect(recenter_scroll_delta({top: 100, height: 50}, area)).toBe(0);
        expect(recenter_scroll_delta({top: 750, height: 50}, area)).toBe(0);
    });

    it("brings a message from above to the middle", () => {
        // The middle of the 700px visible height is at 450.
        expect(recenter_scroll_delta({top: 50, height: 40}, area)).toBe(50 - 450);
    });

    it("brings a message from below to a seventh of the way down", () => {
        expect(recenter_scroll_delta({top: 790, height: 40}, area)).toBe(790 - 200);
    });

    it("keeps a tall message on screen, and a giant one from its top", () => {
        // 600px fits only from 200px down.
        expect(recenter_scroll_delta({top: 900, height: 600}, area)).toBe(900 - 200);
        expect(recenter_scroll_delta({top: 900, height: 2000}, area)).toBe(900 - 100);
    });
});

describe("autoscroll_distance", () => {
    it("follows new messages until the selected one is at the top", () => {
        expect(autoscroll_distance({below: 200, selected_top: 500, area})).toBe(200);
        expect(autoscroll_distance({below: 900, selected_top: 500, area})).toBe(400);
        expect(autoscroll_distance({below: 900, selected_top: 100, area})).toBe(0);
        expect(autoscroll_distance({below: 900, selected_top: 40, area})).toBe(0);
        expect(autoscroll_distance({below: 900, selected_top: undefined, area})).toBe(0);
    });
});

describe("amount_to_paginate", () => {
    it("is a page less some overlap, and at least a pixel", () => {
        expect(amount_to_paginate(area)).toBe(645);
        expect(amount_to_paginate({top: 0, bottom: 10})).toBe(1);
    });
});

describe("selection_in_view", () => {
    // Rows 1 to 10, 100px each, the first at the top of the visible
    // area; the scroll then moves them by an offset.
    function rows(offset: number): {id: number; top: number; height: number}[] {
        return Array.from({length: 10}, (_, index) => ({
            id: index + 1,
            top: 100 + index * 100 - offset,
            height: 100,
        }));
    }
    const edges = {at_top: false, at_bottom: false};

    it("keeps a selection that is in view", () => {
        expect(selection_in_view(rows(0), 3, area, edges)).toBeUndefined();
        // Partly above the top, but still below the top tenth.
        expect(selection_in_view(rows(20), 1, area, edges)).toBeUndefined();
    });

    it("moves down to the first message far enough down", () => {
        // Row 1 now spans 0 to 100, above the visible area.
        expect(selection_in_view(rows(200), 1, area, edges)).toBe(3);
        // At the top of the list, nothing is too high.
        expect(selection_in_view(rows(200), 1, area, {...edges, at_top: true})).toBeUndefined();
    });

    it("moves up to the last message far enough up", () => {
        // Row 10 starts at 1000, below the 730px threshold.
        expect(selection_in_view(rows(0), 10, area, edges)).toBe(7);
        expect(selection_in_view(rows(0), 10, area, {...edges, at_bottom: true})).toBeUndefined();
    });

    it("moves from a message that is not rendered", () => {
        const rendered = rows(0).slice(2);
        expect(selection_in_view(rendered, 1, area, edges)).toBe(3);
        expect(selection_in_view(rendered, 99, area, edges)).toBe(7);
        expect(selection_in_view([], 1, area, edges)).toBeUndefined();
    });
});

describe("feed_selection", () => {
    it("is shared by a session, and reads its own writes at once", () => {
        const state = make_app_state();
        const selection = feed_selection(state);
        expect(feed_selection(state)).toBe(selection);
        expect(feed_selection(make_app_state())).not.toBe(selection);
        selection.set_selected_id(12);
        expect(selection.current_id()).toBe(12);
    });

    it("is kept by the newest feed that took it", () => {
        const selection = feed_selection(make_app_state());
        const old_feed = selection.take();
        selection.set_selected_id(12);
        const read_ids: number[] = [];
        const new_feed = selection.take((message_id) => {
            read_ids.push(message_id);
        });
        selection.set_selected_id(30);
        selection.give_up(old_feed);
        expect(selection.current_id()).toBe(30);
        selection.read(30);
        selection.give_up(new_feed);
        expect(selection.current_id()).toBe(undefined);
        selection.read(30);
        expect(read_ids).toEqual([30]);
    });
});
