import {describe, expect, it} from "vitest";

import {
    get_next_topic,
    has_next_unread_topic,
    next_unread_direct_message,
} from "../../src/hotkeys/next_unread.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import type {AppState} from "../../src/state/types.ts";
import {add_unread} from "../../src/state/unread.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";

// Channels Denmark (9) and Verona (10), and pinned Zion (12), which
// the sidebar shows first. Topics are newest first.
function make_state(): AppState {
    const state = make_app_state();
    state.channels[12] = make_channel({stream_id: 12, name: "Zion", pin_to_top: true});
    state.topics = {
        9: [
            {topic: "lunch", max_message_id: 30},
            {topic: "dinner", max_message_id: 20},
            {topic: "breakfast", max_message_id: 10},
        ],
        10: [{topic: "plays", max_message_id: 25}],
        12: [{topic: "news", max_message_id: 5}],
    };
    return state;
}

let next_id = 100;
function unread(state: AppState, stream_id: number, topic: string): number {
    next_id += 1;
    add_unread(state, next_id, {stream_id, topic});
    return next_id;
}

function next(
    state: AppState,
    narrow: Narrow | undefined,
    kept_unread = new Set<number>(),
    only_followed_topics = false,
): string | undefined {
    const topic = get_next_topic(state, narrow, kept_unread, {only_followed_topics});
    return topic && `${topic.channel_id}:${topic.topic}`;
}

describe("get_next_topic", () => {
    it("goes through the sidebar's channels, and their topics newest first", () => {
        const state = make_state();
        expect(next(state, undefined)).toBeUndefined();
        unread(state, 9, "dinner");
        unread(state, 9, "breakfast");
        unread(state, 12, "news");
        unread(state, 10, "plays");
        expect(next(state, {kind: "combined_feed"})).toBe("12:news");
        expect(next(state, {kind: "channel", channel_id: 9})).toBe("9:dinner");
        expect(next(state, {kind: "topic", channel_id: 9, topic: "dinner"})).toBe("9:breakfast");
        // Topics compare without case.
        expect(next(state, {kind: "topic", channel_id: 9, topic: "BREAKFAST"})).toBe("9:dinner");
        expect(next(state, {kind: "topic", channel_id: 10, topic: "plays"})).toBe("12:news");
        // From a search in a topic as from the topic.
        expect(
            next(state, {
                kind: "filter",
                terms: [
                    {operator: "channel", operand: 9, negated: false},
                    {operator: "topic", operand: "dinner", negated: false},
                    {operator: "search", operand: "soup", negated: false},
                ],
            }),
        ).toBe("9:breakfast");
    });

    it("goes to the channels of collapsed sections last", () => {
        const state = make_state();
        unread(state, 9, "dinner");
        unread(state, 10, "plays");
        unread(state, 12, "news");
        const next_with_pinned_collapsed = (narrow: Narrow | undefined): string | undefined => {
            const topic = get_next_topic(state, narrow, new Set(), {
                only_followed_topics: false,
                collapsed_sections: new Set(["pinned"]),
            });
            return topic && `${topic.channel_id}:${topic.topic}`;
        };
        expect(next_with_pinned_collapsed(undefined)).toBe("9:dinner");
        expect(next_with_pinned_collapsed({kind: "topic", channel_id: 9, topic: "dinner"})).toBe(
            "10:plays",
        );
        expect(next_with_pinned_collapsed({kind: "topic", channel_id: 10, topic: "plays"})).toBe(
            "9:dinner",
        );
        state.unread_channel_messages = {};
        unread(state, 12, "news");
        expect(next_with_pinned_collapsed({kind: "channel", channel_id: 10})).toBe("12:news");
    });

    it("comes back to earlier topics of the current channel", () => {
        const state = make_state();
        unread(state, 9, "lunch");
        expect(next(state, {kind: "topic", channel_id: 9, topic: "breakfast"})).toBe("9:lunch");
        expect(next(state, {kind: "topic", channel_id: 9, topic: "lunch"})).toBeUndefined();
    });

    it("skips once a topic the user left unread", () => {
        const state = make_state();
        const first = unread(state, 9, "lunch");
        unread(state, 9, "lunch");
        unread(state, 10, "plays");
        const kept_unread = new Set<number>();
        const lunch: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
        expect(next(state, lunch, kept_unread)).toBe("10:plays");
        expect(kept_unread).toEqual(new Set([first]));
        // From plays, lunch is skipped this once.
        const plays: Narrow = {kind: "topic", channel_id: 10, topic: "plays"};
        expect(next(state, plays, kept_unread)).toBeUndefined();
        expect(next(state, plays, kept_unread)).toBe("9:lunch");
    });

    it("leaves out muted topics and channels, as Zulip does", () => {
        const state = make_state();
        unread(state, 9, "dinner");
        unread(state, 10, "plays");
        state.user_topics = make_user_topics({9: {dinner: "muted"}});
        expect(next(state, {kind: "combined_feed"})).toBe("10:plays");
        // In a muted topic, n goes on to its channel's other topics.
        unread(state, 9, "breakfast");
        expect(next(state, {kind: "topic", channel_id: 9, topic: "dinner"})).toBe("9:breakfast");

        state.channels[10]!.is_muted = true;
        state.user_topics = {};
        expect(next(state, {kind: "topic", channel_id: 9, topic: "breakfast"})).toBe("9:dinner");
        expect(next(state, {kind: "topic", channel_id: 9, topic: "dinner"})).toBe("9:breakfast");
        state.user_topics = make_user_topics({9: {dinner: "muted", breakfast: "muted"}});
        expect(next(state, {kind: "combined_feed"})).toBeUndefined();
        // Inside a topic of the muted channel, n still works.
        state.topics[10]!.push({topic: "acts", max_message_id: 1});
        unread(state, 10, "acts");
        expect(next(state, {kind: "topic", channel_id: 10, topic: "acts"})).toBe("10:plays");
        // An unmuted topic of a muted channel counts.
        state.user_topics = make_user_topics({
            10: {plays: "unmuted"},
            9: {dinner: "muted", breakfast: "muted"},
        });
        expect(next(state, {kind: "combined_feed"})).toBe("10:plays");
    });

    it("goes only to followed topics for Shift+N", () => {
        const state = make_state();
        unread(state, 9, "dinner");
        unread(state, 10, "plays");
        expect(next(state, undefined, new Set(), true)).toBeUndefined();
        state.channels[10]!.is_muted = true;
        state.user_topics = make_user_topics({10: {plays: "followed"}});
        expect(next(state, undefined, new Set(), true)).toBe("10:plays");
    });
});

describe("next_unread_direct_message", () => {
    function make_dm_state(): AppState {
        const state = make_app_state();
        // The current user is 11.
        state.recent_dm_conversations = {"8": 50, "8,12": 40, "11": 30, "12": 20};
        return state;
    }

    it("goes to the next recent conversation with unread messages", () => {
        const state = make_dm_state();
        expect(next_unread_direct_message(state, undefined)).toBeUndefined();
        add_unread(state, 1, {conversation: "12"});
        add_unread(state, 2, {conversation: "8,12"});
        add_unread(state, 3, {conversation: "11"});
        expect(next_unread_direct_message(state, {kind: "combined_feed"})).toEqual([8, 12]);
        expect(next_unread_direct_message(state, {kind: "dm", user_ids: [8, 12]})).toEqual([11]);
        expect(next_unread_direct_message(state, {kind: "dm", user_ids: [11]})).toEqual([12]);
        // From a search in a conversation as from the conversation.
        expect(
            next_unread_direct_message(state, {
                kind: "filter",
                terms: [
                    {operator: "dm", operand: [8, 12], negated: false},
                    {operator: "search", operand: "soup", negated: false},
                ],
            }),
        ).toEqual([11]);
        // It wraps around, leaving out the current conversation.
        expect(next_unread_direct_message(state, {kind: "dm", user_ids: [12]})).toEqual([8, 12]);
    });

    it("leaves out the current conversation when it is the only one", () => {
        const state = make_dm_state();
        add_unread(state, 1, {conversation: "8"});
        expect(next_unread_direct_message(state, {kind: "dm", user_ids: [8]})).toBeUndefined();
    });
});

describe("has_next_unread_topic", () => {
    it("is about topics other than the current one, and not muted", () => {
        const state = make_state();
        const lunch: Narrow = {kind: "topic", channel_id: 9, topic: "Lunch"};
        expect(has_next_unread_topic(state, lunch)).toBe(false);
        unread(state, 9, "lunch");
        expect(has_next_unread_topic(state, lunch)).toBe(false);
        expect(has_next_unread_topic(state, {kind: "channel", channel_id: 9})).toBe(true);
        unread(state, 10, "plays");
        expect(has_next_unread_topic(state, lunch)).toBe(true);
        state.channels[10]!.is_muted = true;
        expect(has_next_unread_topic(state, lunch)).toBe(false);
    });

    it("agrees with the n key about the topic without a name", () => {
        const state = make_state();
        state.topics[9]!.unshift({topic: "", max_message_id: 40});
        unread(state, 9, "");
        const channel: Narrow = {kind: "channel", channel_id: 9};
        const nameless: Narrow = {kind: "topic", channel_id: 9, topic: ""};
        expect(next(state, channel)).toBe("9:");
        expect(has_next_unread_topic(state, channel)).toBe(true);
        expect(next(state, nameless)).toBeUndefined();
        expect(has_next_unread_topic(state, nameless)).toBe(false);
    });

    it("ignores unread messages of a channel once the user leaves it", () => {
        const state = make_state();
        unread(state, 10, "plays");
        expect(has_next_unread_topic(state, {kind: "combined_feed"})).toBe(true);
        delete state.channels[10];
        expect(has_next_unread_topic(state, {kind: "combined_feed"})).toBe(false);
        expect(next(state, {kind: "combined_feed"})).toBeUndefined();
    });

    it("counts a topic that the n key skips once", () => {
        const state = make_state();
        const kept_unread = new Set([unread(state, 9, "lunch")]);
        const dinner: Narrow = {kind: "topic", channel_id: 9, topic: "dinner"};
        expect(has_next_unread_topic(state, dinner)).toBe(true);
        expect(next(state, dinner, kept_unread)).toBeUndefined();
        expect(next(state, dinner, kept_unread)).toBe("9:lunch");
    });

    it("judges each channel by its own muting, wherever the user is", () => {
        const state = make_state();
        state.channels[10]!.is_muted = true;
        unread(state, 10, "plays");
        expect(has_next_unread_topic(state, {kind: "channel", channel_id: 10})).toBe(false);
        expect(has_next_unread_topic(state, {kind: "channel", channel_id: 9})).toBe(false);
        state.user_topics = make_user_topics({10: {plays: "followed"}});
        expect(has_next_unread_topic(state, {kind: "channel", channel_id: 9})).toBe(true);
        state.user_topics = {};
        unread(state, 9, "lunch");
        expect(has_next_unread_topic(state, {kind: "channel", channel_id: 10})).toBe(true);
    });
});
