import {expect, it} from "vitest";

import {
    channel_unread_count,
    combined_feed_unread_count,
    get_unread_counts,
    topic_unread_count,
} from "../../src/left_sidebar/unread_counts.ts";
import {
    add_unread,
    remove_all_unreads,
    remove_unread,
    set_unread_channel,
} from "../../src/state/unread.ts";
import {make_app_state, make_channel} from "../fixtures/app_state.ts";

function unread(...message_ids: number[]): Record<number, true> {
    return Object.fromEntries(message_ids.map((message_id) => [message_id, true]));
}

it("counts unread messages by channel and topic", () => {
    const state = make_app_state({
        unread_message_ids: unread(1, 2, 3, 4, 5, 6),
        unread_channel_messages: {
            1: {stream_id: 9, topic: "lunch"},
            2: {stream_id: 9, topic: "Lunch"},
            3: {stream_id: 9, topic: "dinner"},
            4: {stream_id: 10, topic: "plays"},
        },
    });
    const counts = get_unread_counts(state);
    expect(channel_unread_count(counts, 9)).toBe(3);
    expect(channel_unread_count(counts, 10)).toBe(1);
    expect(channel_unread_count(counts, 11)).toBe(0);
    expect(topic_unread_count(counts, 9, "LUNCH")).toBe(2);
    expect(topic_unread_count(counts, 9, "dinner")).toBe(1);
    expect(topic_unread_count(counts, 9, "breakfast")).toBe(0);
    expect(topic_unread_count(counts, 11, "lunch")).toBe(0);
    // Unread messages that are not channel messages.
    expect(counts.direct_messages).toBe(2);
});

it("follows the counts as messages are read, unread and moved", () => {
    const state = make_app_state();
    add_unread(state, 1, {stream_id: 9, topic: "lunch"});
    add_unread(state, 2, {stream_id: 9, topic: "Lunch"});
    add_unread(state, 3, undefined);
    expect(state.unread_topic_counts).toEqual({9: {lunch: 2}});
    expect(state.unread_direct_message_count).toBe(1);
    // Marking an unread message as unread again counts it once.
    add_unread(state, 2, {stream_id: 9, topic: "Lunch"});
    add_unread(state, 3, undefined);
    expect(state.unread_direct_message_count).toBe(1);
    set_unread_channel(state, 2, {stream_id: 10, topic: "plays"});
    expect(state.unread_topic_counts).toEqual({9: {lunch: 1}, 10: {plays: 1}});
    remove_unread(state, 1);
    remove_unread(state, 3);
    // Not unread.
    remove_unread(state, 4);
    expect(state.unread_topic_counts).toEqual({10: {plays: 1}});
    expect(get_unread_counts(state).direct_messages).toBe(0);
    add_unread(state, 5, undefined);
    remove_all_unreads(state);
    expect(state.unread_topic_counts).toEqual({});
    expect(state.unread_direct_message_count).toBe(0);
});

it("counts in the Combined feed what the combined feed shows", () => {
    const state = make_app_state({
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark"}),
            10: make_channel({stream_id: 10, name: "Verona", is_muted: true}),
        },
        unread_message_ids: unread(1, 2, 3, 4, 5, 6, 7, 8),
        unread_channel_messages: {
            1: {stream_id: 9, topic: "lunch"},
            2: {stream_id: 10, topic: "plays"},
            3: {stream_id: 99, topic: "elsewhere"},
            4: {stream_id: 9, topic: "Dinner"},
            5: {stream_id: 10, topic: "Acts"},
            6: {stream_id: 10, topic: "scenes"},
            7: {stream_id: 9, topic: "tea"},
        },
        user_topics: {
            9: {dinner: "muted", tea: "followed"},
            10: {acts: "unmuted", scenes: "followed"},
        },
    });
    const counts = get_unread_counts(state);
    // The direct message 8, lunch and tea in Denmark, and the unmuted
    // and followed topics of the muted Verona; not the muted topic,
    // the muted channel's other topic or the unsubscribed channel.
    expect(combined_feed_unread_count(counts, state)).toBe(5);
});
