// Messages, the narrows that list them and the topic lists, kept
// consistent with each other. Used by the event reducers and the
// actions.

import type {FetchedMessage, ServerMessage} from "../api/server_message.ts";

import {message_matches_narrow, narrow_from_key} from "./narrow_filter.ts";
import type {AppState, Message, NarrowMessages, TopicSummary} from "./types.ts";

export function is_mentioned(flags: string[]): boolean {
    return (
        flags.includes("mentioned") ||
        flags.includes("stream_wildcard_mentioned") ||
        flags.includes("topic_wildcard_mentioned")
    );
}

export function convert_message(server_message: ServerMessage, flags: string[]): Message {
    const base = {
        id: server_message.id,
        sender_id: server_message.sender_id,
        sender_full_name: server_message.sender_full_name,
        sender_email: server_message.sender_email,
        avatar_url: server_message.avatar_url ?? null,
        timestamp: server_message.timestamp,
        content: server_message.content,
        reactions: server_message.reactions,
        is_read: flags.includes("read"),
        is_starred: flags.includes("starred"),
        is_mentioned: is_mentioned(flags),
        is_local_echo: false,
        last_edit_timestamp: server_message.last_edit_timestamp,
    };
    if (server_message.type === "stream") {
        return {
            ...base,
            type: "stream",
            stream_id: server_message.stream_id,
            topic: server_message.subject,
        };
    }
    return {
        ...base,
        type: "private",
        recipient_ids: server_message.display_recipient
            .map((recipient) => recipient.id)
            .toSorted((a, b) => a - b),
    };
}

export function convert_fetched_message(fetched: FetchedMessage): Message {
    return convert_message(fetched, fetched.flags);
}

// Whether a message with this id falls inside the contiguous range
// of messages a narrow has loaded, so adding it leaves no gap.
function in_loaded_range(narrow: NarrowMessages, message_id: number): boolean {
    const first = narrow.message_ids[0];
    const last = narrow.message_ids.at(-1);
    if (first === undefined || last === undefined) {
        return narrow.found_oldest && narrow.found_newest;
    }
    return (
        (narrow.found_oldest || message_id > first) && (narrow.found_newest || message_id < last)
    );
}

function insert_sorted(message_ids: number[], message_id: number): void {
    const index = message_ids.findLastIndex((id) => id <= message_id);
    if (message_ids[index] !== message_id) {
        message_ids.splice(index + 1, 0, message_id);
    }
}

// Adds a stored message to every loaded narrow it belongs to.
export function add_to_narrows(draft: AppState, message: Message): void {
    for (const [key, narrow_messages] of Object.entries(draft.narrows)) {
        const narrow = narrow_from_key(key);
        if (
            narrow !== undefined &&
            message_matches_narrow(message, narrow, draft) &&
            in_loaded_range(narrow_messages, message.id)
        ) {
            insert_sorted(narrow_messages.message_ids, message.id);
        }
    }
}

export function remove_from_narrows(draft: AppState, message_ids: Set<number>): void {
    for (const narrow_messages of Object.values(draft.narrows)) {
        if (narrow_messages.message_ids.some((id) => message_ids.has(id))) {
            narrow_messages.message_ids = narrow_messages.message_ids.filter(
                (id) => !message_ids.has(id),
            );
        }
    }
}

// Removes messages that no longer match a narrow, such as after a
// move, and adds those that now do.
export function refresh_narrows(draft: AppState, message_ids: number[]): void {
    const messages = message_ids
        .map((id) => draft.messages[id])
        .filter((message) => message !== undefined);
    for (const [key, narrow_messages] of Object.entries(draft.narrows)) {
        const narrow = narrow_from_key(key);
        if (narrow === undefined) {
            continue;
        }
        const leaving = new Set(
            messages
                .filter((message) => !message_matches_narrow(message, narrow, draft))
                .map((message) => message.id),
        );
        if (narrow_messages.message_ids.some((id) => leaving.has(id))) {
            narrow_messages.message_ids = narrow_messages.message_ids.filter(
                (id) => !leaving.has(id),
            );
        }
        for (const message of messages) {
            if (!leaving.has(message.id) && in_loaded_range(narrow_messages, message.id)) {
                insert_sorted(narrow_messages.message_ids, message.id);
            }
        }
    }
}

function find_topic(topics: TopicSummary[], topic: string): TopicSummary | undefined {
    const lower = topic.toLowerCase();
    return topics.find((summary) => summary.topic.toLowerCase() === lower);
}

function sort_topics(topics: TopicSummary[]): void {
    topics.sort((a, b) => b.max_message_id - a.max_message_id);
}

// Records that a topic of a subscribed channel has a message. The
// topic keeps the spelling of its newest message, as in the web
// app's stream_topic_history.ts.
export function note_topic_message(
    draft: AppState,
    channel_id: number,
    topic: string,
    message_id: number,
): void {
    const topics = draft.topics[channel_id];
    if (topics === undefined) {
        return;
    }
    const summary = find_topic(topics, topic);
    if (summary === undefined) {
        topics.push({topic, max_message_id: message_id});
    } else if (message_id >= summary.max_message_id) {
        summary.topic = topic;
        summary.max_message_id = message_id;
    } else {
        return;
    }
    sort_topics(topics);
}

export function remove_topic(draft: AppState, channel_id: number, topic: string): void {
    const topics = draft.topics[channel_id];
    const summary = topics && find_topic(topics, topic);
    if (topics !== undefined && summary !== undefined) {
        topics.splice(topics.indexOf(summary), 1);
    }
}

// Whether one of these messages was the newest one of its topic, so
// the topic's newest message is no longer known.
export function topic_lost_newest(
    draft: AppState,
    channel_id: number,
    topic: string,
    message_ids: number[],
): boolean {
    const topics = draft.topics[channel_id];
    const summary = topics && find_topic(topics, topic);
    return summary !== undefined && message_ids.includes(summary.max_message_id);
}

// Merges a topic list fetched from the server. A topic whose newest
// message is newer than the server's list knew of, and still known,
// came from an event during the request, and is kept.
export function set_channel_topics(
    draft: AppState,
    channel_id: number,
    server_topics: {name: string; max_id: number}[],
): void {
    const current = draft.topics[channel_id];
    if (current === undefined) {
        return;
    }
    const server_max_id = Math.max(0, ...server_topics.map((topic) => topic.max_id));
    const topics = server_topics.map((topic) => ({
        topic: topic.name,
        max_message_id: topic.max_id,
    }));
    for (const summary of current) {
        const id = summary.max_message_id;
        const still_known =
            draft.messages[id] !== undefined || draft.unread_message_ids[id] !== undefined;
        if (id > server_max_id && still_known) {
            const existing = find_topic(topics, summary.topic);
            if (existing === undefined) {
                topics.push({...summary});
            } else {
                existing.topic = summary.topic;
                existing.max_message_id = summary.max_message_id;
            }
        }
    }
    sort_topics(topics);
    draft.topics[channel_id] = topics;
}
