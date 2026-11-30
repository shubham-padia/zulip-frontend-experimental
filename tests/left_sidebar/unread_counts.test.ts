import {expect, it} from "vitest";

import {
    channel_unread_count,
    combined_feed_unread_count,
    get_unread_counts,
    topic_unread_count,
} from "../../src/left_sidebar/unread_counts.ts";
import {
    make_app_state,
    make_channel,
    make_channel_message,
    make_direct_message,
} from "../fixtures/app_state.ts";

function unread(...message_ids: number[]): Record<number, true> {
    return Object.fromEntries(message_ids.map((message_id) => [message_id, true]));
}

it("counts unread messages by channel and topic", () => {
    const state = make_app_state({
        unread_message_ids: unread(1, 2, 3, 4),
        unread_channel_messages: {
            1: {stream_id: 9, topic: "lunch"},
            2: {stream_id: 9, topic: "Lunch"},
            3: {stream_id: 9, topic: "dinner"},
            4: {stream_id: 10, topic: "plays"},
            // Read now; only unread_message_ids says what is unread.
            5: {stream_id: 10, topic: "plays"},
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
    expect(counts.direct_messages).toBe(0);
});

it("finds the channel of a loaded unread message", () => {
    const state = make_app_state({
        unread_message_ids: unread(1, 2, 3),
        messages: {
            1: make_channel_message({id: 1, stream_id: 10, topic: "plays", is_read: false}),
            2: make_direct_message({id: 2, is_read: false}),
        },
    });
    const counts = get_unread_counts(state);
    expect(topic_unread_count(counts, 10, "plays")).toBe(1);
    // Message 3 is not loaded and has no channel, so it is a direct
    // message.
    expect(counts.direct_messages).toBe(2);
});

it("leaves muted and unsubscribed channels out of the Combined feed count", () => {
    const state = make_app_state({
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark"}),
            10: make_channel({stream_id: 10, name: "Verona", is_muted: true}),
        },
        unread_message_ids: unread(1, 2, 3, 4),
        unread_channel_messages: {
            1: {stream_id: 9, topic: "lunch"},
            2: {stream_id: 10, topic: "plays"},
            3: {stream_id: 99, topic: "elsewhere"},
        },
    });
    const counts = get_unread_counts(state);
    expect(combined_feed_unread_count(counts, state.channels)).toBe(2);
});
