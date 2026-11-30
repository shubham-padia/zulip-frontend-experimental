// Unread state, as in zulip/zulip's web/src/unread.ts (Apache-2.0).
// It keeps the channel and topic of each unread channel message, so
// that counts include messages that are not loaded.

import type {AppState, Message} from "./types.ts";

export type UnreadChannelMessage = AppState["unread_channel_messages"][number];

export function unread_channel_of(message: Message): UnreadChannelMessage | undefined {
    return message.type === "stream"
        ? {stream_id: message.stream_id, topic: message.topic}
        : undefined;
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
        return;
    }
    existing.stream_id = channel.stream_id;
    existing.topic = channel.topic;
}

// Marks a message as unread; channel is undefined for a direct
// message.
export function add_unread(
    draft: AppState,
    message_id: number,
    channel: UnreadChannelMessage | undefined,
): void {
    draft.unread_message_ids[message_id] = true;
    if (channel !== undefined) {
        set_unread_channel(draft, message_id, channel);
    }
    const message = draft.messages[message_id];
    if (message !== undefined) {
        message.is_read = false;
    }
}

export function remove_unread(draft: AppState, message_id: number): void {
    if (draft.unread_message_ids[message_id] !== undefined) {
        Reflect.deleteProperty(draft.unread_message_ids, message_id);
        Reflect.deleteProperty(draft.unread_channel_messages, message_id);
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
    for (const message of Object.values(draft.messages)) {
        message.is_read = true;
    }
}
