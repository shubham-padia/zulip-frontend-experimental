import {describe, expect, it} from "vitest";

import {
    all_others_muted,
    is_excluded_for_user_mutes,
    is_user_muted,
    narrow_excludes_muted_users,
} from "../src/muted_users.ts";
import type {NarrowCanonicalTerm} from "../src/narrow_terms.ts";
import type {Narrow} from "../src/narrow_url.ts";

import {make_app_state} from "./fixtures/app_state.ts";
import {make_channel_message, make_direct_message} from "./fixtures/example_message.ts";

const state = make_app_state({muted_users: {8: 1_764_000_000, 12: 1_764_000_000}});

it("tells muted users", () => {
    expect(is_user_muted(state, 8)).toBe(true);
    expect(is_user_muted(state, 11)).toBe(false);
});

it("tells conversations with only muted users", () => {
    expect(all_others_muted([8, 11], state)).toBe(true);
    expect(all_others_muted([8, 11, 12], state)).toBe(true);
    expect(all_others_muted([8, 11, 13], state)).toBe(false);
    // The conversation with oneself.
    expect(all_others_muted([11], state)).toBe(false);
});

it("leaves out direct messages with only muted users", () => {
    expect(is_excluded_for_user_mutes(make_direct_message({id: 1}), state)).toBe(true);
    expect(
        is_excluded_for_user_mutes(make_direct_message({id: 1, recipient_ids: [8, 11, 13]}), state),
    ).toBe(false);
    // Channel messages from muted users stay, hidden.
    expect(is_excluded_for_user_mutes(make_channel_message({id: 1}), state)).toBe(false);
});

describe("narrow_excludes_muted_users", () => {
    function filter(...terms: NarrowCanonicalTerm[]): Narrow {
        return {kind: "filter", terms};
    }

    it("excludes them from views of many conversations", () => {
        for (const narrow of [
            {kind: "combined_feed"},
            {kind: "mentions"},
            {kind: "channel", channel_id: 9},
            {kind: "topic", channel_id: 9, topic: "lunch"},
            filter({operator: "is", operand: "dm", negated: false}),
            filter({operator: "search", operand: "hello", negated: false}),
        ] satisfies Narrow[]) {
            expect(narrow_excludes_muted_users(narrow)).toBe(true);
        }
    });

    it("keeps them where the user asks for a user, or for starred or muted messages", () => {
        for (const narrow of [
            {kind: "starred"},
            {kind: "my_reactions"},
            {kind: "dm", user_ids: [8]},
            filter({operator: "dm", operand: [8], negated: false}),
            filter({operator: "dm-including", operand: [8], negated: false}),
            filter({operator: "sender", operand: 8, negated: false}),
            filter(
                {operator: "is", operand: "starred", negated: false},
                {operator: "search", operand: "a", negated: false},
            ),
            filter({operator: "is", operand: "muted", negated: false}),
        ] satisfies Narrow[]) {
            expect(narrow_excludes_muted_users(narrow)).toBe(false);
        }
        expect(
            narrow_excludes_muted_users({
                kind: "filter",
                terms: [{operator: "in", operand: "home", negated: true}],
            }),
        ).toBe(false);
        expect(
            narrow_excludes_muted_users({
                kind: "filter",
                terms: [{operator: "is", operand: "starred", negated: true}],
            }),
        ).toBe(true);
    });
});
