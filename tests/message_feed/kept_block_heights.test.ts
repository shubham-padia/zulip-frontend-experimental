import {expect, test} from "vitest";

import {keep_block_heights, kept_block_heights} from "../../src/message_feed/kept_block_heights.ts";
import {make_app_state} from "../fixtures/app_state.ts";

const state = make_app_state();

test("a feed gets its heights back while it starts with the same block", () => {
    expect(kept_block_heights(state, "feed", [1, 2])).toBeUndefined();
    keep_block_heights(state, "feed", [1, 2], [[20, 30], 40]);
    expect(kept_block_heights(state, "feed", [1, 2, 3])).toEqual([[20, 30], 40]);
    expect(kept_block_heights(state, "feed", [0, 1, 2])).toBeUndefined();
    expect(kept_block_heights(state, "other", [1, 2])).toBeUndefined();
});

test("an empty feed keeps nothing", () => {
    keep_block_heights(state, "empty", [], [[], 40]);
    expect(kept_block_heights(state, "empty", [])).toBeUndefined();
});

test("the feeds used last are kept", () => {
    for (let feed = 0; feed < 31; feed += 1) {
        keep_block_heights(state, String(feed), [1], [[20], 40]);
    }
    expect(kept_block_heights(state, "0", [1])).toBeUndefined();
    expect(kept_block_heights(state, "1", [1])).toBeDefined();
    expect(kept_block_heights(state, "30", [1])).toBeDefined();
});
