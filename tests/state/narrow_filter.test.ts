import {describe, expect, it} from "vitest";

import type {Narrow} from "../../src/narrow_url.ts";
import {
    message_matches_narrow,
    narrow_from_key,
    narrow_terms,
} from "../../src/state/narrow_filter.ts";
import {narrow_key} from "../../src/state/narrow_key.ts";
import {
    make_app_state,
    make_channel,
    make_channel_message,
    make_direct_message,
} from "../fixtures/app_state.ts";

const state = make_app_state({
    channels: {
        9: make_channel({stream_id: 9, name: "Denmark"}),
        10: make_channel({stream_id: 10, name: "Verona", is_muted: true}),
    },
    user_topics: {
        9: {dinner: "muted"},
        10: {plays: "unmuted", acts: "followed"},
    },
});

const narrows: Narrow[] = [
    {kind: "combined_feed"},
    {kind: "channel", channel_id: 9},
    {kind: "topic", channel_id: 9, topic: "lunch"},
    {kind: "topic", channel_id: 9, topic: "a: b"},
    {kind: "dm", user_ids: [8]},
    {kind: "dm", user_ids: [8, 12]},
    {kind: "mentions"},
    {kind: "starred"},
    {kind: "my_reactions"},
];

describe("narrow_terms", () => {
    it("uses channel ids, topics and user ids", () => {
        expect(narrows.map((narrow) => narrow_terms(narrow, 11))).toEqual([
            [{operator: "in", operand: "home"}],
            [{operator: "channel", operand: 9}],
            [
                {operator: "channel", operand: 9},
                {operator: "topic", operand: "lunch"},
            ],
            [
                {operator: "channel", operand: 9},
                {operator: "topic", operand: "a: b"},
            ],
            [{operator: "dm", operand: [8]}],
            [{operator: "dm", operand: [8, 12]}],
            [{operator: "is", operand: "mentioned"}],
            [{operator: "is", operand: "starred"}],
            [
                {operator: "has", operand: "reaction"},
                {operator: "sender", operand: 11},
            ],
        ]);
    });
});

describe("narrow_from_key", () => {
    it("inverts narrow_key, with topics in lower case", () => {
        for (const narrow of narrows) {
            expect(narrow_from_key(narrow_key(narrow))).toEqual(narrow);
        }
        expect(narrow_from_key(narrow_key({kind: "topic", channel_id: 9, topic: "Lunch"}))).toEqual(
            {kind: "topic", channel_id: 9, topic: "lunch"},
        );
    });

    it("rejects unknown keys", () => {
        expect(narrow_from_key("search:lunch")).toBeUndefined();
    });
});

describe("message_matches_narrow", () => {
    const lunch = make_channel_message({id: 1, stream_id: 9, topic: "Lunch"});
    const muted = make_channel_message({id: 2, stream_id: 10, topic: "lunch"});
    const unsubscribed = make_channel_message({id: 3, stream_id: 99, topic: "lunch"});
    const dm = make_direct_message({id: 4, recipient_ids: [8, 11]});
    const group_dm = make_direct_message({id: 5, recipient_ids: [8, 11, 12]});
    const self_dm = make_direct_message({id: 6, recipient_ids: [11]});

    function matching_ids(narrow: Narrow): number[] {
        return [lunch, muted, unsubscribed, dm, group_dm, self_dm]
            .filter((message) => message_matches_narrow(message, narrow, state))
            .map((message) => message.id);
    }

    it("leaves muted channels out of the combined feed", () => {
        expect(matching_ids({kind: "combined_feed"})).toEqual([1, 3, 4, 5, 6]);
    });

    it("follows topic visibility policies in the combined feed", () => {
        const in_feed = (stream_id: number, topic: string): boolean =>
            message_matches_narrow(
                make_channel_message({id: 7, stream_id, topic}),
                {kind: "combined_feed"},
                state,
            );
        expect(in_feed(9, "Dinner")).toBe(false);
        expect(in_feed(10, "Plays")).toBe(true);
        expect(in_feed(10, "acts")).toBe(true);
        expect(in_feed(10, "scenes")).toBe(false);
    });

    it("matches a channel by id", () => {
        expect(matching_ids({kind: "channel", channel_id: 10})).toEqual([2]);
    });

    it("matches a topic ignoring case", () => {
        expect(matching_ids({kind: "topic", channel_id: 9, topic: "LUNCH"})).toEqual([1]);
        expect(matching_ids({kind: "topic", channel_id: 9, topic: "dinner"})).toEqual([]);
    });

    it("matches the exact set of direct message participants", () => {
        expect(matching_ids({kind: "dm", user_ids: [8]})).toEqual([4]);
        expect(matching_ids({kind: "dm", user_ids: [8, 12]})).toEqual([5]);
        expect(matching_ids({kind: "dm", user_ids: [11]})).toEqual([6]);
    });

    it("matches mentions, stars and reactions to the user's messages", () => {
        const reaction = {
            emoji_name: "smile",
            emoji_code: "1f642",
            reaction_type: "unicode_emoji" as const,
            user_id: 8,
        };
        const messages = [
            make_channel_message({id: 1, is_mentioned: true}),
            make_direct_message({id: 2, is_starred: true}),
            make_channel_message({id: 3, sender_id: 11, reactions: [reaction]}),
            make_channel_message({id: 4, sender_id: 8, reactions: [reaction]}),
            make_channel_message({id: 5, sender_id: 11}),
        ];
        const ids = (narrow: Narrow): number[] =>
            messages
                .filter((message) => message_matches_narrow(message, narrow, state))
                .map((message) => message.id);
        expect(ids({kind: "mentions"})).toEqual([1]);
        expect(ids({kind: "starred"})).toEqual([2]);
        expect(ids({kind: "my_reactions"})).toEqual([3]);
        // A place alone, such as of moved messages the client never
        // fetched, cannot belong to these views.
        const place = {type: "stream" as const, stream_id: 9, topic: "lunch"};
        expect(message_matches_narrow(place, {kind: "starred"}, state)).toBe(false);
        expect(message_matches_narrow(place, {kind: "mentions"}, state)).toBe(false);
        expect(message_matches_narrow(place, {kind: "my_reactions"}, state)).toBe(false);
    });
});
