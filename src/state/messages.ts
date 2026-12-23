// Messages, the narrows that list them and the topic lists, kept
// consistent with each other. Used by the event reducers and the
// actions.

import type {FetchedMessage, ServerMessage} from "../api/server_message.ts";
import {sorted_ids} from "../util.ts";

import type {MessagePlace} from "./narrow_filter.ts";
import {
    can_apply_locally,
    message_matches_narrow,
    narrow_from_key,
    place_matches_narrow,
} from "./narrow_filter.ts";
import type {
    AppState,
    Message,
    NarrowMessages,
    RenderedMessageContent,
    TopicSummary,
} from "./types.ts";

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
        submessages: server_message.submessages.toSorted((a, b) => a.id - b.id),
        is_read: flags.includes("read"),
        is_starred: flags.includes("starred"),
        hide_link_previews: flags.includes("hide_link_previews"),
        is_collapsed: flags.includes("collapsed"),
        is_mentioned: is_mentioned(flags),
        is_stream_wildcard_mentioned: flags.includes("stream_wildcard_mentioned"),
        is_topic_wildcard_mentioned: flags.includes("topic_wildcard_mentioned"),
        is_mentioned_directly: flags.includes("mentioned"),
        has_alert_word: flags.includes("has_alert_word"),
        is_me_message: server_message.is_me_message,
        is_local_echo: false,
        last_edit_timestamp: server_message.last_edit_timestamp,
        last_moved_timestamp: server_message.last_moved_timestamp,
        is_historical: false,
    };
    if (server_message.type === "stream") {
        const original_channel_id = server_message.edit_history?.findLast(
            (edit) => edit.prev_stream !== undefined,
        )?.prev_stream;
        return {
            ...base,
            is_historical:
                original_channel_id === undefined ||
                original_channel_id === server_message.stream_id
                    ? flags.includes("historical")
                    : undefined,
            type: "stream",
            stream_id: server_message.stream_id,
            topic: server_message.subject,
            topic_links: server_message.topic_links ?? [],
        };
    }
    return {
        ...base,
        type: "private",
        recipient_ids: sorted_ids(
            server_message.display_recipient.map((recipient) => recipient.id),
        ),
    };
}

export function convert_fetched_message(fetched: FetchedMessage): Message {
    return convert_message(fetched, fetched.flags);
}

// Whether a message with this id falls inside the contiguous range
// of messages a narrow has loaded, so adding it leaves no gap.
export function in_loaded_range(narrow: NarrowMessages, message_id: number): boolean {
    const first = narrow.message_ids[0];
    const last = narrow.message_ids.at(-1);
    if (first === undefined || last === undefined) {
        return narrow.found_oldest && narrow.found_newest;
    }
    return (
        (narrow.found_oldest || message_id > first) && (narrow.found_newest || message_id < last)
    );
}

export function insert_sorted(message_ids: number[], message_id: number): void {
    const index = message_ids.findLastIndex((id) => id <= message_id);
    if (message_ids[index] !== message_id) {
        message_ids.splice(index + 1, 0, message_id);
    }
}

// Adds a stored message to every loaded narrow it belongs to.
export function add_to_narrows(draft: AppState, message: Message): void {
    for (const [key, narrow_messages] of Object.entries(draft.narrows)) {
        const narrow = narrow_from_key(key, draft.current_user_id);
        if (
            narrow !== undefined &&
            message_matches_narrow(message, narrow, draft) &&
            in_loaded_range(narrow_messages, message.id)
        ) {
            insert_sorted(narrow_messages.message_ids, message.id);
        }
    }
}

// Removes ids from a narrow's ids in place, so readers of the other
// ids do not run again.
function remove_ids(message_ids: number[], removing: Set<number>): void {
    for (let index = message_ids.length - 1; index >= 0; index -= 1) {
        if (removing.has(message_ids[index]!)) {
            message_ids.splice(index, 1);
        }
    }
}

export function remove_from_narrows(draft: AppState, message_ids: Set<number>): void {
    for (const narrow_messages of Object.values(draft.narrows)) {
        remove_ids(narrow_messages.message_ids, message_ids);
        forget_search_matches(narrow_messages, message_ids);
    }
}

// Drops the highlights of messages, such as after an edit, until
// the server sends them again.
export function forget_search_matches(
    narrow_messages: NarrowMessages,
    message_ids: Iterable<number>,
): void {
    const matches = narrow_messages.search_matches;
    if (matches === undefined) {
        return;
    }
    for (const id of message_ids) {
        if (matches[id] !== undefined) {
            Reflect.deleteProperty(matches, id);
        }
    }
}

// The loaded narrows that only the server can tell these new or
// changed messages belong to, such as a search, with the messages to
// ask it about, as the web app's maybe_add_narrowed_messages. A
// changed message loses its highlights until the server answers.
export function narrows_to_check_on_server(
    draft: AppState,
    message_ids: number[],
): Map<string, number[]> {
    const checks = new Map<string, number[]>();
    for (const [key, narrow_messages] of Object.entries(draft.narrows)) {
        const narrow = narrow_from_key(key, draft.current_user_id);
        if (narrow === undefined || can_apply_locally(narrow)) {
            continue;
        }
        const ids = message_ids.filter(
            (id) =>
                draft.messages[id]?.is_local_echo === false && in_loaded_range(narrow_messages, id),
        );
        if (ids.length > 0) {
            forget_search_matches(narrow_messages, ids);
            checks.set(key, ids);
        }
    }
    return checks;
}

// Removes messages that no longer match a narrow, such as after a
// move, and adds those that now do.
export function refresh_narrows(draft: AppState, message_ids: number[]): void {
    const messages = message_ids
        .map((id) => draft.messages[id])
        .filter((message) => message !== undefined);
    for (const [key, narrow_messages] of Object.entries(draft.narrows)) {
        const narrow = narrow_from_key(key, draft.current_user_id);
        // The server tells which messages belong to the others.
        if (narrow === undefined || !can_apply_locally(narrow)) {
            continue;
        }
        const leaving = new Set(
            messages
                .filter((message) => !message_matches_narrow(message, narrow, draft))
                .map((message) => message.id),
        );
        remove_ids(narrow_messages.message_ids, leaving);
        for (const message of messages) {
            if (!leaving.has(message.id) && in_loaded_range(narrow_messages, message.id)) {
                insert_sorted(narrow_messages.message_ids, message.id);
            }
        }
    }
}

// The loaded narrows that unloaded messages, now in this place, may
// belong to, such as after a move of messages this client never
// fetched. Such a narrow has to be fetched again.
export function narrows_missing_messages(
    draft: AppState,
    place: MessagePlace,
    message_ids: number[],
): string[] {
    const unloaded = message_ids.filter((id) => draft.messages[id] === undefined);
    return Object.entries(draft.narrows)
        .filter(([key, narrow_messages]) => {
            const narrow = narrow_from_key(key, draft.current_user_id);
            return (
                narrow !== undefined &&
                place_matches_narrow(place, narrow, draft) &&
                unloaded.some((id) => in_loaded_range(narrow_messages, id))
            );
        })
        .map(([key]) => key);
}

function find_topic(topics: TopicSummary[], topic: string): TopicSummary | undefined {
    const lower = topic.toLowerCase();
    return topics.find((summary) => summary.topic.toLowerCase() === lower);
}

// Whether the client knows the channel to have the topic.
export function topic_in_list(state: AppState, channel_id: number, topic: string): boolean {
    return find_topic(state.topics[channel_id] ?? [], topic) !== undefined;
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
    // Keep each topic's object, so readers of unchanged topics do
    // not run again.
    // A channel can have thousands of topics, too many to look for
    // each of them in the whole list.
    const current_by_name = new Map(
        current.map((summary) => [summary.topic.toLowerCase(), summary]),
    );
    const merged = topics.map((topic) => {
        const existing = current_by_name.get(topic.topic.toLowerCase());
        if (existing === undefined) {
            return topic;
        }
        existing.topic = topic.topic;
        existing.max_message_id = topic.max_message_id;
        return existing;
    });
    current.splice(0, current.length, ...merged);
}

function rendered_content_of(message: Message): RenderedMessageContent {
    return {
        content: message.content,
        is_me_message: message.is_me_message,
        is_mentioned: message.is_mentioned,
        is_stream_wildcard_mentioned: message.is_stream_wildcard_mentioned,
        is_topic_wildcard_mentioned: message.is_topic_wildcard_mentioned,
    };
}

// Shows an edit of the message's content before the server confirms
// it, as the web app's echo.edit_locally, keeping what it showed
// before.
export function echo_edit(draft: AppState, message_id: number, echo: RenderedMessageContent): void {
    const message = draft.messages[message_id];
    if (message === undefined) {
        return;
    }
    message.pending_edit ??= rendered_content_of(message);
    Object.assign(message, echo);
}

// Ends the message's echoed edit: the server confirmed it, or its
// own rendering arrived. A failed edit restores what the message
// showed before, unless the server's rendering already replaced it.
export function end_pending_edit(
    draft: AppState,
    message_id: number,
    options: {restore: boolean},
): void {
    const message = draft.messages[message_id];
    const before = message?.pending_edit;
    if (message === undefined || before === undefined) {
        return;
    }
    if (options.restore) {
        Object.assign(message, before);
    }
    delete message.pending_edit;
}
