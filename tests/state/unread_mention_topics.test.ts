import {expect, it} from "vitest";

import {topics_with_unread_mentions} from "../../src/state/unread_mention_topics.ts";
import {make_app_state} from "../fixtures/app_state.ts";

function unread(...message_ids: number[]): Record<number, true> {
    return Object.fromEntries(message_ids.map((message_id) => [message_id, true]));
}

it("finds a channel's topics with unread mentions", () => {
    const state = make_app_state({
        unread_message_ids: unread(1, 2, 3, 4),
        unread_channel_messages: {
            1: {stream_id: 9, topic: "Lunch"},
            2: {stream_id: 9, topic: "dinner"},
            3: {stream_id: 10, topic: "plays"},
        },
        // Message 4 is a direct message.
        unread_mention_ids: unread(1, 3, 4),
    });
    expect(topics_with_unread_mentions(state, 9)).toEqual(new Set(["lunch"]));
    expect(topics_with_unread_mentions(state, 10)).toEqual(new Set(["plays"]));
    expect(topics_with_unread_mentions(state, 11)).toEqual(new Set());
});
