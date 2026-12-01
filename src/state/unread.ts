// Unread state, as in zulip/zulip's web/src/unread.ts (Apache-2.0).
// It keeps the channel and topic of each unread channel message, so
// that counts include messages that are not loaded, and the count of
// each topic and of direct messages, so that reading the counts does
// not read every unread message.

import type {AppState, Message} from "./types.ts";

export type UnreadChannelMessage = AppState["unread_channel_messages"][number];

export function unread_channel_of(message: Message): UnreadChannelMessage | undefined {
    return message.type === "stream"
        ? {stream_id: message.stream_id, topic: message.topic}
        : undefined;
}

// The unread count of each topic, keyed by channel id, then by topic
// in lower case, since topics that differ only in case are the same
// topic.
export function count_unread_topics(
    unread_channel_messages: AppState["unread_channel_messages"],
): AppState["unread_topic_counts"] {
    const counts: AppState["unread_topic_counts"] = {};
    for (const {stream_id, topic} of Object.values(unread_channel_messages)) {
        const topic_counts = (counts[stream_id] ??= {});
        const key = topic.toLowerCase();
        topic_counts[key] = (topic_counts[key] ?? 0) + 1;
    }
    return counts;
}

function change_topic_count(draft: AppState, channel: UnreadChannelMessage, change: number): void {
    const topic_counts = (draft.unread_topic_counts[channel.stream_id] ??= {});
    const key = channel.topic.toLowerCase();
    const count = (topic_counts[key] ?? 0) + change;
    if (count > 0) {
        topic_counts[key] = count;
        return;
    }
    Reflect.deleteProperty(topic_counts, key);
    if (Object.keys(topic_counts).length === 0) {
        Reflect.deleteProperty(draft.unread_topic_counts, channel.stream_id);
    }
}

// Records where an unread channel message is. An existing entry
// keeps its object, so readers of unchanged fields do not run again.
export function set_unread_channel(
    draft: AppState,
    message_id: number,
    channel: UnreadChannelMessage,
): void {
    const existing = draft.unread_channel_messages[message_id];
    if (existing === undefined) {
        draft.unread_channel_messages[message_id] = {
            stream_id: channel.stream_id,
            topic: channel.topic,
        };
        change_topic_count(draft, channel, 1);
        return;
    }
    if (existing.stream_id === channel.stream_id && existing.topic === channel.topic) {
        return;
    }
    change_topic_count(draft, existing, -1);
    existing.stream_id = channel.stream_id;
    existing.topic = channel.topic;
    change_topic_count(draft, channel, 1);
}

// Marks a message as unread; channel is undefined for a direct
// message.
export function add_unread(
    draft: AppState,
    message_id: number,
    channel: UnreadChannelMessage | undefined,
): void {
    const was_unread = draft.unread_message_ids[message_id] !== undefined;
    draft.unread_message_ids[message_id] = true;
    if (channel !== undefined) {
        set_unread_channel(draft, message_id, channel);
    } else if (!was_unread) {
        draft.unread_direct_message_count += 1;
    }
    const message = draft.messages[message_id];
    if (message !== undefined) {
        message.is_read = false;
    }
}

export function remove_unread(draft: AppState, message_id: number): void {
    if (draft.unread_message_ids[message_id] !== undefined) {
        Reflect.deleteProperty(draft.unread_message_ids, message_id);
        const channel = draft.unread_channel_messages[message_id];
        if (channel !== undefined) {
            change_topic_count(draft, channel, -1);
            Reflect.deleteProperty(draft.unread_channel_messages, message_id);
        } else {
            draft.unread_direct_message_count -= 1;
        }
    }
    const message = draft.messages[message_id];
    if (message !== undefined) {
        message.is_read = true;
    }
}

export function remove_all_unreads(draft: AppState): void {
    for (const message_id of Object.keys(draft.unread_message_ids)) {
        Reflect.deleteProperty(draft.unread_message_ids, message_id);
    }
    for (const message_id of Object.keys(draft.unread_channel_messages)) {
        Reflect.deleteProperty(draft.unread_channel_messages, message_id);
    }
    for (const channel_id of Object.keys(draft.unread_topic_counts)) {
        Reflect.deleteProperty(draft.unread_topic_counts, channel_id);
    }
    draft.unread_direct_message_count = 0;
    for (const message of Object.values(draft.messages)) {
        message.is_read = true;
    }
}
