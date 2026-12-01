import {describe, expect, it} from "vitest";

import type {ComposeDefaults, ComposeRecipient} from "../../src/compose/compose_recipient.ts";
import {
    narrow_compose_defaults,
    same_recipient,
    same_recipient_exactly,
} from "../../src/compose/compose_recipient.ts";
import type {NarrowCanonicalTerm} from "../../src/narrow_terms.ts";
import {make_app_state} from "../fixtures/app_state.ts";

describe("narrow_compose_defaults", () => {
    const state = make_app_state();

    it("takes the channel and topic of a topic narrow", () => {
        expect(
            narrow_compose_defaults({kind: "topic", channel_id: 9, topic: "lunch"}, state),
        ).toEqual({channel_id: 9, topic: "lunch"});
        expect(narrow_compose_defaults({kind: "channel", channel_id: 10}, state)).toEqual({
            channel_id: 10,
        });
    });

    it("leaves out channels the user is not subscribed to", () => {
        expect(
            narrow_compose_defaults({kind: "topic", channel_id: 404, topic: "x"}, state),
        ).toEqual({
            topic: "x",
        });
    });

    it("takes the recipients of a DM narrow if all are known", () => {
        expect(narrow_compose_defaults({kind: "dm", user_ids: [8, 12]}, state)).toEqual({
            user_ids: [8, 12],
        });
        expect(narrow_compose_defaults({kind: "dm", user_ids: [8, 99]}, state)).toEqual({});
    });

    it("has nothing for views of many conversations, or no narrow", () => {
        expect(narrow_compose_defaults({kind: "combined_feed"}, state)).toEqual({});
        expect(narrow_compose_defaults({kind: "mentions"}, state)).toEqual({});
        expect(narrow_compose_defaults({kind: "starred"}, state)).toEqual({});
        expect(narrow_compose_defaults({kind: "my_reactions"}, state)).toEqual({});
        expect(narrow_compose_defaults(undefined, state)).toEqual({});
    });
});

describe("narrow_compose_defaults for searches", () => {
    const state = make_app_state();

    it("takes a single channel, topic or conversation", () => {
        expect(
            narrow_compose_defaults(
                {
                    kind: "filter",
                    terms: [
                        {operator: "channel", operand: 9, negated: false},
                        {operator: "topic", operand: "lunch", negated: false},
                        {operator: "search", operand: "x", negated: false},
                    ],
                },
                state,
            ),
        ).toEqual({channel_id: 9, topic: "lunch"});
        expect(
            narrow_compose_defaults(
                {
                    kind: "filter",
                    terms: [
                        {operator: "dm", operand: [8], negated: false},
                        {operator: "is", operand: "starred", negated: false},
                    ],
                },
                state,
            ),
        ).toEqual({user_ids: [8]});
    });

    it("takes nothing from negated, repeated or unknown terms", () => {
        const defaults = (terms: NarrowCanonicalTerm[]): ComposeDefaults =>
            narrow_compose_defaults({kind: "filter", terms}, state);
        expect(defaults([{operator: "channel", operand: 9, negated: true}])).toEqual({});
        expect(
            defaults([
                {operator: "channel", operand: 9, negated: false},
                {operator: "channel", operand: 10, negated: false},
            ]),
        ).toEqual({});
        expect(defaults([{operator: "channel", operand: 99, negated: false}])).toEqual({});
        expect(defaults([{operator: "dm", operand: [99], negated: false}])).toEqual({});
    });
});

describe("same_recipient", () => {
    it("compares topics without case, and recipients in any order", () => {
        const lunch: ComposeRecipient = {kind: "channel", channel_id: 9, topic: "lunch"};
        const other_case: ComposeRecipient = {kind: "channel", channel_id: 9, topic: "Lunch"};
        expect(same_recipient(lunch, other_case)).toBe(true);
        expect(same_recipient_exactly(lunch, other_case)).toBe(false);
        expect(same_recipient(lunch, {kind: "channel", channel_id: 10, topic: "lunch"})).toBe(
            false,
        );
        expect(
            same_recipient({kind: "dm", user_ids: [8, 12]}, {kind: "dm", user_ids: [12, 8]}),
        ).toBe(true);
        expect(same_recipient({kind: "dm", user_ids: [8]}, {kind: "dm", user_ids: [8, 12]})).toBe(
            false,
        );
        expect(same_recipient(lunch, {kind: "dm", user_ids: [8]})).toBe(false);
        expect(same_recipient_exactly({kind: "dm", user_ids: [8]}, lunch)).toBe(false);
    });
});
