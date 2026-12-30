import {expect, it} from "vitest";

import {conversation_start} from "../../src/message_feed/conversation_start.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {make_feed_state} from "../fixtures/feed_state.ts";

const lunch: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
const direct_messages: Narrow = {kind: "dm", user_ids: [11]};

function topic_state(fields: Parameters<typeof make_feed_state>[2] = {}): AppState {
    const messages = [4, 5].map((id) => make_channel_message({id, stream_id: 9, topic: "lunch"}));
    const state = make_feed_state(lunch, messages, fields);
    state.channels[9]!.history_public_to_subscribers = true;
    return state;
}

it("finds where a topic and a direct message conversation begin", () => {
    expect(conversation_start(topic_state(), lunch)).toEqual({message_id: 4, kind: "topic"});
    expect(
        conversation_start(
            make_feed_state(direct_messages, [make_direct_message({id: 7})]),
            direct_messages,
        ),
    ).toEqual({message_id: 7, kind: "direct_message"});
});

it("claims no start where the user may not see earlier messages", () => {
    const first_visible = {message_id: 4, kind: "first_visible"};
    const protected_history = topic_state();
    protected_history.channels[9]!.history_public_to_subscribers = false;
    expect(conversation_start(protected_history, lunch)).toEqual(first_visible);
    expect(conversation_start(topic_state({fields: {history_limited: true}}), lunch)).toEqual(
        first_visible,
    );
    // Such as a channel that the user lost access to.
    const unknown_channel = topic_state();
    delete unknown_channel.channels[9];
    expect(conversation_start(unknown_channel, lunch)).toEqual(first_visible);
});

it("waits for the oldest messages, and leaves other feeds alone", () => {
    expect(conversation_start(topic_state({fields: {found_oldest: false}}), lunch)).toBeUndefined();
    expect(conversation_start(make_feed_state(lunch, []), lunch)).toBeUndefined();
    const channel: Narrow = {kind: "channel", channel_id: 9};
    expect(
        conversation_start(make_feed_state(channel, [make_channel_message({id: 1})]), channel),
    ).toBeUndefined();
});
