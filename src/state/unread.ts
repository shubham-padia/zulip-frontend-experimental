// Unread state, as in zulip/zulip's web/src/unread.ts (Apache-2.0).
// It keeps the channel and topic of each unread channel message and
// the conversation of each unread direct message, so that counts
// include messages that are not loaded, and the count of each topic
// and conversation, so that reading the counts does not read every
// unread message.

import type {Narrow} from "../narrow_url.ts";
import {pm_lookup_key_from_user_ids} from "../people.ts";
import {name_key} from "../util.ts";

import type {MessagePlace} from "./narrow_filter.ts";
import {message_matches_narrow, unread_place_is_in_narrow} from "./narrow_filter.ts";
import type {AppState, Message} from "./types.ts";
import {is_topic_visible_in_home} from "./user_topics.ts";

export type UnreadChannelMessage = AppState["unread_channel_messages"][number];

// A direct message's conversation, by pm_lookup_key_from_user_ids().
export type UnreadDirectMessage = {conversation: string};

export type UnreadPlace = UnreadChannelMessage | UnreadDirectMessage;

// An unread message's place, and whether it mentions the user.
export type UnreadEntry = {place: UnreadPlace | undefined; is_mentioned: boolean};

// A message that became read, with what makes it unread again.
export type ReadMessage = {id: number; entry: UnreadEntry};

export function unread_entry(state: AppState, message_id: number): UnreadEntry {
    const conversation = state.unread_direct_messages[message_id];
    return {
        place:
            state.unread_channel_messages[message_id] ??
            (conversation === undefined ? undefined : {conversation}),
        is_mentioned: state.unread_mention_ids[message_id] !== undefined,
    };
}

export function unread_place_of(message: Message, current_user_id: number): UnreadPlace {
    return message.type === "stream"
        ? {stream_id: message.stream_id, topic: message.topic}
        : {conversation: pm_lookup_key_from_user_ids(message.recipient_ids, current_user_id)};
}

// Where an unread message is, from the unread state, which knows
// messages that are not loaded. Undefined for a direct message whose
// conversation the client does not know.
export function unread_place(
    state: Pick<AppState, "current_user_id" | "unread_channel_messages" | "unread_direct_messages">,
    message_id: number,
): MessagePlace | undefined {
    const channel = state.unread_channel_messages[message_id];
    if (channel !== undefined) {
        return {type: "stream", stream_id: channel.stream_id, topic: channel.topic};
    }
    const conversation = state.unread_direct_messages[message_id];
    if (conversation === undefined) {
        return undefined;
    }
    return {
        type: "private",
        recipient_ids: [...conversation.split(",").map(Number), state.current_user_id],
    };
}

// The unread messages that the client knows to be in a narrow. For
// some narrows, such as a sender's messages, it takes a loaded message
// to tell.
export function unread_messages_in_narrow(state: AppState, narrow: Narrow): ReadMessage[] {
    return Object.keys(state.unread_message_ids)
        .map(Number)
        .filter((id) => {
            const message = state.messages[id];
            if (message !== undefined) {
                return message_matches_narrow(message, narrow, state);
            }
            const place = unread_place(state, id);
            return place !== undefined && unread_place_is_in_narrow(place, narrow, state);
        })
        .map((id) => ({id, entry: unread_entry(state, id)}));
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
        const key = name_key(topic);
        topic_counts[key] = (topic_counts[key] ?? 0) + 1;
    }
    return counts;
}

function change_topic_count(draft: AppState, channel: UnreadChannelMessage, change: number): void {
    const topic_counts = (draft.unread_topic_counts[channel.stream_id] ??= {});
    const key = name_key(channel.topic);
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

function change_conversation_count(draft: AppState, conversation: string, change: number): void {
    const count = (draft.unread_direct_message_counts[conversation] ?? 0) + change;
    if (count > 0) {
        draft.unread_direct_message_counts[conversation] = count;
    } else {
        Reflect.deleteProperty(draft.unread_direct_message_counts, conversation);
    }
}

// How a message mentions the current user: personally or by a user
// group, from the "mentioned" flag, or by a wildcard such as
// @**all** or @**topic**.
export type MentionKinds = {direct: boolean; wildcard: boolean};

export function mention_kinds_of_flags(flags: readonly string[]): MentionKinds {
    return {
        direct: flags.includes("mentioned"),
        wildcard:
            flags.includes("stream_wildcard_mentioned") ||
            flags.includes("topic_wildcard_mentioned"),
    };
}

// A loaded message keeps whether it is mentioned in any way, and by
// which wildcards, so a message mentioned both personally and by a
// wildcard counts as mentioned by the wildcard.
export function mention_kinds_of_message(message: Message): MentionKinds {
    const wildcard = message.is_stream_wildcard_mentioned || message.is_topic_wildcard_mentioned;
    return {direct: message.is_mentioned && !wildcard, wildcard};
}

// Whether an unread message counts as an unread mention, as the web
// app's update_message_for_mention: a personal mention always does;
// a wildcard mention only where the combined feed shows the message,
// so not in a muted topic, or in a muted channel's topic that is not
// unmuted or followed.
export function counts_as_unread_mention(
    state: Pick<AppState, "channels" | "user_topics">,
    place: UnreadPlace | undefined,
    kinds: MentionKinds,
): boolean {
    if (kinds.direct) {
        return true;
    }
    if (!kinds.wildcard) {
        return false;
    }
    return (
        place === undefined ||
        !("stream_id" in place) ||
        is_topic_visible_in_home(state, place.stream_id, place.topic)
    );
}

// Marks a message as unread, at its place: its channel and topic, or
// its direct message conversation; undefined for a direct message
// whose conversation the client does not know.
export function add_unread(
    draft: AppState,
    message_id: number,
    place: UnreadPlace | undefined,
): void {
    const was_unread = draft.unread_message_ids[message_id] !== undefined;
    draft.unread_message_ids[message_id] = true;
    if (place !== undefined && "stream_id" in place) {
        set_unread_channel(draft, message_id, place);
    } else if (!was_unread) {
        draft.unread_direct_message_count += 1;
        if (place !== undefined) {
            draft.unread_direct_messages[message_id] = place.conversation;
            change_conversation_count(draft, place.conversation, 1);
        }
    }
    const message = draft.messages[message_id];
    if (message !== undefined) {
        message.is_read = false;
    }
}

// Records whether an unread message mentions the user, as
// unread.ts's unread_mentions_counter. A read message is never
// recorded.
export function set_unread_mention(
    draft: AppState,
    message_id: number,
    is_mentioned: boolean,
): void {
    const was_mentioned = draft.unread_mention_ids[message_id] !== undefined;
    if (is_mentioned && !was_mentioned && draft.unread_message_ids[message_id] !== undefined) {
        draft.unread_mention_ids[message_id] = true;
        draft.unread_mention_count += 1;
    } else if (!is_mentioned && was_mentioned) {
        Reflect.deleteProperty(draft.unread_mention_ids, message_id);
        draft.unread_mention_count -= 1;
    }
}

export function remove_unread(draft: AppState, message_id: number): void {
    set_unread_mention(draft, message_id, false);
    if (draft.unread_message_ids[message_id] !== undefined) {
        Reflect.deleteProperty(draft.unread_message_ids, message_id);
        const channel = draft.unread_channel_messages[message_id];
        if (channel !== undefined) {
            change_topic_count(draft, channel, -1);
            Reflect.deleteProperty(draft.unread_channel_messages, message_id);
        } else {
            draft.unread_direct_message_count -= 1;
            const conversation = draft.unread_direct_messages[message_id];
            if (conversation !== undefined) {
                change_conversation_count(draft, conversation, -1);
                Reflect.deleteProperty(draft.unread_direct_messages, message_id);
            }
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
    for (const message_id of Object.keys(draft.unread_mention_ids)) {
        Reflect.deleteProperty(draft.unread_mention_ids, message_id);
    }
    draft.unread_mention_count = 0;
    for (const message_id of Object.keys(draft.unread_direct_messages)) {
        Reflect.deleteProperty(draft.unread_direct_messages, message_id);
    }
    for (const conversation of Object.keys(draft.unread_direct_message_counts)) {
        Reflect.deleteProperty(draft.unread_direct_message_counts, conversation);
    }
    for (const message of Object.values(draft.messages)) {
        message.is_read = true;
    }
}
