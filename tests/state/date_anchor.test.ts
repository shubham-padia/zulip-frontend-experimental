import {describe, expect, it} from "vitest";

import type {Narrow} from "../../src/narrow_url.ts";
import {loaded_date_anchor_message_id, narrow_anchor_date} from "../../src/state/date_anchor.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_feed_state} from "../fixtures/feed_state.ts";

const dated: Narrow = {
    kind: "filter",
    terms: [
        {operator: "channel", operand: 9, negated: false},
        {operator: "date", operand: "2025-11-30", negated: false},
    ],
};
const midnight = new Date(2025, 10, 30);
const seconds = midnight.getTime() / 1000;

describe("narrow_anchor_date", () => {
    it("is the local midnight of a date term, where the server can find it", () => {
        const state = make_app_state();
        expect(narrow_anchor_date(dated, state)).toEqual(midnight);
        expect(narrow_anchor_date({kind: "channel", channel_id: 9}, state)).toBeUndefined();
        expect(narrow_anchor_date({kind: "filter", terms: []}, state)).toBeUndefined();
        state.realm.zulip_feature_level = 444;
        expect(narrow_anchor_date(dated, state)).toBeUndefined();
    });
});

describe("loaded_date_anchor_message_id", () => {
    it("finds the day's first loaded message, when the loaded ones have it", () => {
        expect(loaded_date_anchor_message_id(dated, midnight, make_app_state())).toBeUndefined();
        const state = make_feed_state(
            dated,
            [
                make_channel_message({id: 5, timestamp: seconds - 60}),
                make_channel_message({id: 7, timestamp: seconds + 60}),
                make_channel_message({id: 8, timestamp: seconds + 90, is_local_echo: true}),
            ],
            {fields: {found_oldest: false, found_newest: false}},
        );
        expect(loaded_date_anchor_message_id(dated, midnight, state)).toBe(7);
        expect(loaded_date_anchor_message_id(dated, new Date(2025, 10, 29), state)).toBeUndefined();
    });
});
