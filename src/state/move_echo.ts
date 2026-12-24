// Shows a move of a whole topic before the server's events confirm
// it: a rename, a move to another channel, or resolving the topic.

import type {UpdateMessageEvent} from "../api/server_events.ts";
import {code_point_length, same_stream_and_topic} from "../util.ts";

import {apply_move, new_event_effects} from "./events.ts";
import type {MessagesMoved, TopicPlace} from "./message_moves.ts";
import {refresh_narrows, topic_in_list} from "./messages.ts";
import {narrow_key} from "./narrow_key.ts";
import type {AppState, NarrowMessages, TopicSummary} from "./types.ts";
import {set_unread_channel} from "./unread.ts";
import {get_user_topic, set_user_topic} from "./user_topics.ts";

function key_of(place: TopicPlace): string {
    return narrow_key({kind: "topic", channel_id: place.stream_id, topic: place.topic});
}

function is_in(place: TopicPlace | undefined, topic: TopicPlace): boolean {
    return place !== undefined && same_stream_and_topic(place, topic);
}

function copy_narrow(narrow: NarrowMessages): NarrowMessages {
    return {...narrow, message_ids: [...narrow.message_ids]};
}

function copy_topics(topics: readonly TopicSummary[] | undefined): TopicSummary[] | undefined {
    return topics?.map((summary) => ({...summary}));
}

function loaded_message_ids(state: AppState, place: TopicPlace): number[] {
    return Object.values(state.messages)
        .filter(
            (message) =>
                message.type === "stream" && is_in(message, place) && !message.is_local_echo,
        )
        .map((message) => message.id);
}

// The move of all of a topic's messages that the client knows of, or
// undefined where only the server can tell what it leads to: joining
// another topic, leaving the user's channels, or a name that the server
// shortens, as when a long topic is resolved.
export function whole_topic_move(
    state: AppState,
    from: TopicPlace,
    to: TopicPlace,
): MessagesMoved | undefined {
    if (
        is_in(from, to) ||
        code_point_length(to.topic) > state.realm.max_topic_length ||
        state.channels[to.stream_id] === undefined ||
        state.narrows[key_of(to)] !== undefined ||
        state.narrows[key_of(from)]?.loading === true ||
        topic_in_list(state, to.stream_id, to.topic)
    ) {
        return undefined;
    }
    const message_ids = new Set(loaded_message_ids(state, from));
    for (const [id, place] of Object.entries(state.unread_channel_messages)) {
        if (is_in(place, from)) {
            message_ids.add(Number(id));
        }
    }
    return message_ids.size === 0
        ? undefined
        : {message_ids: [...message_ids], from, to, propagate_mode: "change_all"};
}

// Applies the move, and returns what undoes it.
export function echo_move(draft: AppState, move: MessagesMoved): (draft: AppState) => void {
    const {message_ids, from, to} = move;
    const loaded = message_ids
        .map((id) => draft.messages[id])
        .filter((message) => message?.type === "stream")
        .map(({id, topic, last_moved_timestamp}) => ({id, topic, last_moved_timestamp}));
    const narrow = draft.narrows[key_of(from)];
    const old_narrow = narrow && copy_narrow(narrow);
    const channel_ids = [...new Set([from.stream_id, to.stream_id])];
    const old_topics = channel_ids.map((id) => ({id, topics: copy_topics(draft.topics[id])}));
    const user_topic = get_user_topic(draft, from.stream_id, from.topic);
    const old_user_topic = user_topic && {...user_topic};

    // The view of the topic under its new name has the same messages.
    if (narrow !== undefined && !narrow.failed) {
        draft.narrows[key_of(to)] = copy_narrow(narrow);
    }
    // The server moves the topic's visibility policy with it.
    set_user_topic(
        draft,
        to.stream_id,
        to.topic,
        old_user_topic && {...old_user_topic, topic_name: to.topic},
    );
    set_user_topic(draft, from.stream_id, from.topic, undefined);
    const event: UpdateMessageEvent = {
        id: -1,
        type: "update_message",
        message_id: message_ids[0]!,
        message_ids,
        flags: [],
        edit_timestamp: Math.floor(Date.now() / 1000),
        rendering_only: false,
        stream_id: from.stream_id,
        new_stream_id: to.stream_id,
        orig_subject: from.topic,
        subject: to.topic,
        propagate_mode: "change_all",
    };
    // The server's event has the effects, once it has moved the
    // messages.
    apply_move(draft, event, new_event_effects());

    return (current) => {
        set_user_topic(current, from.stream_id, from.topic, old_user_topic);
        set_user_topic(current, to.stream_id, to.topic, undefined);
        for (const {id, topic, last_moved_timestamp} of loaded) {
            const message = current.messages[id];
            if (message?.type === "stream") {
                message.stream_id = from.stream_id;
                message.topic = topic;
                message.last_moved_timestamp = last_moved_timestamp;
            }
        }
        for (const id of message_ids) {
            if (current.unread_channel_messages[id] !== undefined) {
                set_unread_channel(current, id, {stream_id: from.stream_id, topic: from.topic});
            }
        }
        for (const {id, topics} of old_topics) {
            if (topics !== undefined) {
                current.topics[id] = topics;
            }
        }
        Reflect.deleteProperty(current.narrows, key_of(to));
        if (old_narrow !== undefined) {
            current.narrows[key_of(from)] = old_narrow;
        }
        // With any messages that came since.
        refresh_narrows(current, loaded_message_ids(current, from));
    };
}
