import {describe, expect, it} from "vitest";

import {narrow_place} from "../src/narrow_place.ts";
import type {NarrowCanonicalTerm} from "../src/narrow_terms.ts";

const search: NarrowCanonicalTerm = {operator: "search", operand: "lunch", negated: false};

describe("narrow_place", () => {
    it("is what a channel, topic or direct message view is of", () => {
        expect(narrow_place({kind: "channel", channel_id: 9})).toEqual({channel_id: 9});
        expect(narrow_place({kind: "topic", channel_id: 10, topic: "plays"})).toEqual({
            channel_id: 10,
            topic: "plays",
        });
        expect(narrow_place({kind: "dm", user_ids: [8, 12]})).toEqual({user_ids: [8, 12]});
        expect(narrow_place({kind: "combined_feed"})).toEqual({});
        expect(narrow_place(undefined)).toEqual({});
    });

    it("is where a search looks, if in one place", () => {
        expect(
            narrow_place({
                kind: "filter",
                terms: [
                    {operator: "channel", operand: 9, negated: false},
                    {operator: "topic", operand: "plays", negated: false},
                    search,
                ],
            }),
        ).toEqual({channel_id: 9, topic: "plays"});
        expect(
            narrow_place({
                kind: "filter",
                terms: [{operator: "dm", operand: [8], negated: false}, search],
            }),
        ).toEqual({user_ids: [8]});
        // Not where it does not look, nor in two places.
        expect(
            narrow_place({
                kind: "filter",
                terms: [{operator: "channel", operand: 9, negated: true}, search],
            }),
        ).toEqual({});
        expect(
            narrow_place({
                kind: "filter",
                terms: [
                    {operator: "topic", operand: "plays", negated: false},
                    {operator: "topic", operand: "lunch", negated: false},
                ],
            }),
        ).toEqual({});
    });
});
