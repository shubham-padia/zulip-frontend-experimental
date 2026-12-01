import {describe, expect, it} from "vitest";

import {adjacent_channel_id, narrow_channel_id} from "../../src/hotkeys/channel_cycle.ts";
import {make_app_state, make_channel} from "../fixtures/app_state.ts";

describe("narrow_channel_id", () => {
    it("is the channel of a channel, topic or one-channel search view", () => {
        expect(narrow_channel_id({kind: "channel", channel_id: 9})).toBe(9);
        expect(narrow_channel_id({kind: "topic", channel_id: 10, topic: "plays"})).toBe(10);
        expect(
            narrow_channel_id({
                kind: "filter",
                terms: [
                    {operator: "channel", operand: 9, negated: false},
                    {operator: "search", operand: "lunch", negated: false},
                ],
            }),
        ).toBe(9);
        expect(
            narrow_channel_id({
                kind: "filter",
                terms: [{operator: "channel", operand: 9, negated: true}],
            }),
        ).toBeUndefined();
        expect(narrow_channel_id({kind: "combined_feed"})).toBeUndefined();
        expect(narrow_channel_id({kind: "dm", user_ids: [8]})).toBeUndefined();
        expect(narrow_channel_id(undefined)).toBeUndefined();
    });
});

describe("adjacent_channel_id", () => {
    // Pinned Zion (12) first, then Denmark (9) and Verona (10), then
    // muted Zealand (13).
    const state = make_app_state();
    state.channels[12] = make_channel({stream_id: 12, name: "Zion", pin_to_top: true});
    state.channels[13] = make_channel({stream_id: 13, name: "Zealand", is_muted: true});

    it("goes through the sidebar's channels, wrapping around", () => {
        expect(adjacent_channel_id(state, 12, 1)).toBe(9);
        expect(adjacent_channel_id(state, 10, 1)).toBe(13);
        expect(adjacent_channel_id(state, 13, 1)).toBe(12);
        expect(adjacent_channel_id(state, 9, -1)).toBe(12);
        expect(adjacent_channel_id(state, 12, -1)).toBe(13);
    });

    it("goes to the first or last channel from one not in the sidebar", () => {
        expect(adjacent_channel_id(state, 99, 1)).toBe(12);
        expect(adjacent_channel_id(state, 99, -1)).toBe(13);
        expect(adjacent_channel_id({...state, channels: {}}, 99, 1)).toBeUndefined();
    });
});
