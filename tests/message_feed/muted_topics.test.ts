import {describe, expect, it} from "vitest";

import {
    excludes_muted_topics,
    last_visible_id_up_to,
    visible_message_ids,
} from "../../src/message_feed/muted_topics.ts";
import type {NarrowCanonicalTerm} from "../../src/narrow_terms.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";

function filter(...terms: NarrowCanonicalTerm[]): Narrow {
    return {kind: "filter", terms};
}

function is(operand: string, negated = false): NarrowCanonicalTerm {
    return {operator: "is", operand, negated};
}

describe("excludes_muted_topics", () => {
    it("follows the web app's Filter.excludes_muted_topics", () => {
        expect(excludes_muted_topics({kind: "combined_feed"})).toBe(true);
        expect(excludes_muted_topics({kind: "channel", channel_id: 9})).toBe(true);
        expect(excludes_muted_topics({kind: "mentions"})).toBe(true);
        expect(excludes_muted_topics({kind: "my_reactions"})).toBe(true);
        expect(excludes_muted_topics({kind: "topic", channel_id: 9, topic: "lunch"})).toBe(false);
        expect(excludes_muted_topics({kind: "dm", user_ids: [8]})).toBe(false);
        expect(excludes_muted_topics({kind: "starred"})).toBe(false);
        expect(excludes_muted_topics(filter(is("resolved")))).toBe(true);
        expect(excludes_muted_topics(filter(is("resolved", true)))).toBe(true);
        expect(
            excludes_muted_topics(filter({operator: "search", operand: "pizza", negated: false})),
        ).toBe(false);
        expect(excludes_muted_topics(filter(is("muted")))).toBe(false);
        expect(excludes_muted_topics(filter(is("dm")))).toBe(false);
        expect(
            excludes_muted_topics(filter({operator: "in", operand: "home", negated: true})),
        ).toBe(false);
        expect(
            excludes_muted_topics(
                filter(
                    {operator: "channel", operand: 9, negated: false},
                    {operator: "topic", operand: "lunch", negated: false},
                ),
            ),
        ).toBe(false);
    });
});

describe("visible_message_ids", () => {
    it("leaves out the messages of muted topics only", () => {
        const state = make_app_state({
            messages: {
                1: make_channel_message({id: 1, topic: "Lunch"}),
                2: make_channel_message({id: 2, topic: "dinner"}),
                3: make_direct_message({id: 3}),
            },
            user_topics: make_user_topics({9: {lunch: "muted", dinner: "followed"}}),
        });
        expect(visible_message_ids({kind: "channel", channel_id: 9}, [1, 2, 3], state)).toEqual([
            2, 3,
        ]);
        const topic: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
        expect(visible_message_ids(topic, [1], state)).toEqual([1]);
    });

    it("leaves out direct messages with only muted users where Zulip does", () => {
        const state = make_app_state({
            messages: {
                1: make_channel_message({id: 1, sender_id: 8, topic: "Lunch"}),
                2: make_direct_message({id: 2, recipient_ids: [8, 11]}),
                3: make_direct_message({id: 3, recipient_ids: [8, 11, 12]}),
            },
            muted_users: {8: 1_764_000_000},
            user_topics: make_user_topics({9: {lunch: "muted"}}),
        });
        // Message 99 is not loaded, so stays.
        expect(visible_message_ids({kind: "combined_feed"}, [1, 2, 3, 99], state)).toEqual([3, 99]);
        // A topic shows muted topics, but not muted users' direct messages.
        const topic: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
        expect(visible_message_ids(topic, [1, 2], state)).toEqual([1]);
        expect(visible_message_ids({kind: "dm", user_ids: [8]}, [2], state)).toEqual([2]);
    });
});

it("finds the message above what the user missed, also where the last one is hidden", () => {
    expect(last_visible_id_up_to([1, 2, 5], 2)).toBe(2);
    expect(last_visible_id_up_to([1, 2, 5], 4)).toBe(2);
    expect(last_visible_id_up_to([5], 4)).toBeUndefined();
    expect(last_visible_id_up_to([1, 2, 5], undefined)).toBeUndefined();
});
