// The conversations of Recent conversations, from the loaded
// messages, as in zulip/zulip's web/src/recent_view_data.ts,
// recent_senders.ts and recent_view_ui.ts (Apache-2.0).

import {createMemo, createRoot, runWithOwner} from "solid-js";

import type {FolderFilter} from "../channels/channels_route.ts";
import {calendar_days_between} from "../dates.ts";
import {$t, intl} from "../i18n.ts";
import {build_people_matcher, get_display_full_name, get_recipient_names} from "../people.ts";
import {listed_visibility_policy} from "../popovers/kept_topic_visibility.ts";
import type {AppState, Message} from "../state/types.ts";
import {direct_message_key} from "../state/unread.ts";
import {topic_display_name, topic_key} from "../topics.ts";
import {query_matches_string_in_any_order, strcmp} from "../typeahead/typeahead.ts";
import {same_ids} from "../util.ts";
import type {TopicsFilter} from "../views/views_util.ts";
import {policy_passes_filter} from "../views/views_util.ts";

type ConversationBase = {
    key: string;
    last_message_id: number;
    // Seconds since the epoch.
    last_timestamp: number;
    // Whether the current user sent one of the loaded messages, as
    // in the web app, which knows no more than that.
    participated: boolean;
    // The users who sent the loaded messages, most recent first.
    sender_ids: number[];
};

export type RecentTopic = ConversationBase & {
    kind: "topic";
    channel_id: number;
    // The spelling of the newest message.
    topic: string;
};

export type RecentDirectMessage = ConversationBase & {
    kind: "dm";
    // The other participants, sorted, or the current user alone.
    user_ids: number[];
};

export type RecentConversation = RecentTopic | RecentDirectMessage;

export type RecentViewFilters = {
    include_dms: boolean;
    unread: boolean;
    participated: boolean;
    topics: TopicsFilter;
    // The folder whose channels' topics show, as the web app's
    // folder_filter_value.
    folder: FolderFilter;
    search: string;
};

export type RecentViewSort = {
    column: "channel" | "conversation" | "unread" | "time";
    descending: boolean;
};

function conversation_key(message: Message, current_user_id: number): string {
    return message.type === "stream"
        ? topic_key(message.stream_id, message.topic)
        : `dm:${direct_message_key(message.recipient_ids, current_user_id)}`;
}

// What some of the loaded messages say of their conversations: each
// one, and its senders with the id of their newest message.
type ConversationParts = Map<
    string,
    {conversation: RecentConversation; senders: Map<number, number>}
>;

function conversation_parts(
    messages: Iterable<Message>,
    current_user_id: number,
): ConversationParts {
    const parts: ConversationParts = new Map();
    for (const message of messages) {
        const key = conversation_key(message, current_user_id);
        let part = parts.get(key);
        if (part === undefined) {
            const base = {
                key,
                last_message_id: message.id,
                last_timestamp: message.timestamp,
                participated: false,
                sender_ids: [],
            };
            part = {
                conversation:
                    message.type === "stream"
                        ? {
                              ...base,
                              kind: "topic",
                              channel_id: message.stream_id,
                              topic: message.topic,
                          }
                        : {
                              ...base,
                              kind: "dm",
                              user_ids: direct_message_key(message.recipient_ids, current_user_id)
                                  .split(",")
                                  .map(Number),
                          },
                senders: new Map(),
            };
            parts.set(key, part);
        }
        const {conversation, senders} = part;
        if (message.id >= conversation.last_message_id) {
            conversation.last_message_id = message.id;
            conversation.last_timestamp = message.timestamp;
            if (conversation.kind === "topic" && message.type === "stream") {
                conversation.topic = message.topic;
            }
        }
        conversation.participated ||= message.sender_id === current_user_id;
        senders.set(message.sender_id, Math.max(senders.get(message.sender_id) ?? 0, message.id));
    }
    return parts;
}

// The conversations of all the parts, newest first.
function merge_parts(all_parts: ConversationParts[]): RecentConversation[] {
    const merged: ConversationParts = new Map();
    for (const parts of all_parts) {
        for (const [key, {conversation, senders}] of parts) {
            const existing = merged.get(key);
            if (existing === undefined) {
                merged.set(key, {conversation, senders: new Map(senders)});
                continue;
            }
            const newest =
                conversation.last_message_id > existing.conversation.last_message_id
                    ? conversation
                    : existing.conversation;
            existing.conversation = {
                ...newest,
                participated: conversation.participated || existing.conversation.participated,
            };
            for (const [sender_id, message_id] of senders) {
                existing.senders.set(
                    sender_id,
                    Math.max(existing.senders.get(sender_id) ?? 0, message_id),
                );
            }
        }
    }
    return merged
        .values()
        .map(({conversation, senders}) => ({
            ...conversation,
            sender_ids: [...senders]
                .toSorted((a, b) => b[1] - a[1])
                .map(([sender_id]) => sender_id),
        }))
        .toArray()
        .toSorted((a, b) => b.last_message_id - a.last_message_id);
}

type ConversationsState = Pick<AppState, "messages" | "current_user_id">;

// Every conversation of the loaded messages, newest first.
export function get_recent_conversations(state: ConversationsState): RecentConversation[] {
    return merge_parts([conversation_parts(Object.values(state.messages), state.current_user_id)]);
}

function is_same_conversation(a: RecentConversation, b: RecentConversation): boolean {
    return (
        a.last_message_id === b.last_message_id &&
        a.participated === b.participated &&
        (a.kind === "dm" || (b.kind === "topic" && a.topic === b.topic)) &&
        same_ids(a.sender_ids, b.sender_ids)
    );
}

const MESSAGE_GROUPS = 64;

type MessageGroup = {
    ids: readonly number[];
    parts: () => ConversationParts;
    dispose: () => void;
};

// What was read of the messages, by group, for each account. It stays
// when the user leaves Recent conversations, so that coming back only
// reads the groups whose messages changed.
const kept_groups = new WeakMap<object, (MessageGroup | undefined)[]>();

function group_parts(state: ConversationsState, index: number, ids: number[]): ConversationParts {
    let groups = kept_groups.get(state);
    if (groups === undefined) {
        groups = [];
        kept_groups.set(state, groups);
    }
    const kept = groups[index];
    if (kept !== undefined && same_ids(kept.ids, ids)) {
        return kept.parts();
    }
    kept?.dispose();
    const group = runWithOwner(null, () =>
        createRoot((dispose): MessageGroup => ({
            ids,
            parts: createMemo(() =>
                conversation_parts(
                    ids.flatMap((id) => state.messages[id] ?? []),
                    state.current_user_id,
                ),
            ),
            dispose,
        })),
    );
    groups[index] = group;
    return group.parts();
}

// get_recent_conversations, kept up to date. Reading thousands of
// messages from the store takes far longer than putting them
// together, so the messages are read in groups, and a change to one
// message reads only its own group again.
//
// A conversation that did not change keeps its object, so that its
// row does not run again.
export function create_recent_conversations(state: ConversationsState): () => RecentConversation[] {
    const grouped_ids = createMemo(() => {
        const groups = Array.from({length: MESSAGE_GROUPS}, (): number[] => []);
        for (const key of Object.keys(state.messages)) {
            const id = Number(key);
            // A message being sent has a fraction in its id.
            groups[Math.trunc(id) % MESSAGE_GROUPS]!.push(id);
        }
        return groups;
    });
    let previous = new Map<string, RecentConversation>();
    return createMemo(() => {
        const parts = grouped_ids().map((ids, index) => group_parts(state, index, ids));
        const conversations = merge_parts(parts).map((conversation) => {
            const before = previous.get(conversation.key);
            return before !== undefined && is_same_conversation(before, conversation)
                ? before
                : conversation;
        });
        previous = new Map(conversations.map((conversation) => [conversation.key, conversation]));
        return conversations;
    });
}

export function conversation_unread_count(
    conversation: RecentConversation,
    state: Pick<AppState, "unread_topic_counts" | "unread_direct_message_counts">,
): number {
    if (conversation.kind === "topic") {
        return (
            state.unread_topic_counts[conversation.channel_id]?.[
                conversation.topic.toLowerCase()
            ] ?? 0
        );
    }
    return state.unread_direct_message_counts[conversation.user_ids.join(",")] ?? 0;
}

type FilterState = Pick<
    AppState,
    | "channels"
    | "users"
    | "current_user_id"
    | "user_topics"
    | "muted_user_ids"
    | "unread_topic_counts"
    | "unread_direct_message_counts"
    | "realm"
>;

// As recent_view_ui.filters_should_hide_row, the other way round.
export function conversation_passes_filters(
    conversation: RecentConversation,
    filters: RecentViewFilters,
    state: FilterState,
): boolean {
    if (filters.unread && conversation_unread_count(conversation, state) === 0) {
        return false;
    }
    if (filters.participated && !conversation.participated) {
        return false;
    }
    // With a folder chosen, direct messages are hidden, as in the web
    // app.
    if (filters.folder !== "any" && conversation.kind === "dm") {
        return false;
    }
    if (conversation.kind === "dm") {
        if (!filters.include_dms) {
            return false;
        }
        // A conversation only with muted users is hidden.
        if (conversation.user_ids.every((user_id) => state.muted_user_ids[user_id] === true)) {
            return false;
        }
        if (filters.search.trim() === "") {
            return true;
        }
        const matcher = build_people_matcher(filters.search);
        return conversation.user_ids.some((user_id) => {
            const user = state.users[user_id];
            return user !== undefined && matcher(user);
        });
    }
    const channel = state.channels[conversation.channel_id];
    if (channel === undefined) {
        return false;
    }
    if (
        filters.folder !== "any" &&
        channel.folder_id !== (filters.folder === "uncategorized" ? null : filters.folder)
    ) {
        return false;
    }
    const {channel_id, topic} = conversation;
    const policy = listed_visibility_policy(state, channel_id, topic);
    if (!policy_passes_filter(state, filters.topics, channel_id, policy)) {
        return false;
    }
    const topic_name = topic_display_name(conversation.topic, state.realm);
    return query_matches_string_in_any_order(filters.search, `${channel.name} ${topic_name}`, " ");
}

// The names that sort a conversation in the Channel and Conversation
// columns: for a topic, its channel's and its own; for direct
// messages, the participants'.
function sort_names(
    conversation: RecentConversation,
    state: FilterState,
): {channel: string; conversation: string} {
    if (conversation.kind === "topic") {
        return {
            channel: state.channels[conversation.channel_id]?.name ?? "",
            conversation: conversation.topic,
        };
    }
    const names = get_recipient_names(conversation.user_ids, state).join(", ");
    return {channel: names, conversation: names};
}

function compare_lower(a: string, b: string): number {
    return strcmp(a.toLowerCase(), b.toLowerCase());
}

// As recent_view_ui's sort functions: by time, or by name, with
// direct messages apart from topics, and ties newest first.
export function sort_recent_conversations(
    conversations: readonly RecentConversation[],
    sort: RecentViewSort,
    state: FilterState,
): RecentConversation[] {
    const direction = sort.descending ? -1 : 1;
    if (sort.column === "time") {
        return conversations.toSorted(
            (a, b) => direction * (a.last_message_id - b.last_message_id),
        );
    }
    if (sort.column === "unread") {
        // As the web app's unread_sort: conversations with unread
        // messages come first in either direction, then by their
        // count, then by time.
        return conversations.toSorted((a, b) => {
            const a_count = conversation_unread_count(a, state);
            const b_count = conversation_unread_count(b, state);
            if (a_count > 0 !== b_count > 0) {
                return a_count > 0 ? -1 : 1;
            }
            return direction * (a_count - b_count || a.last_message_id - b.last_message_id);
        });
    }
    const column = sort.column;
    return conversations.toSorted(
        (a, b) =>
            direction *
                (compare_lower(a.kind, b.kind) ||
                    compare_lower(sort_names(a, state)[column], sort_names(b, state)[column])) ||
            b.last_message_id - a.last_message_id,
    );
}

// As the web app's timerender.relative_time_string_from_date, with
// the short form of minutes, as Recent conversations uses it.
export function relative_time_string(timestamp: number, now: Date): string {
    const date = new Date(timestamp * 1000);
    const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
    if (minutes <= 2) {
        return $t({defaultMessage: "Just now"});
    }
    if (minutes < 60) {
        return $t({defaultMessage: "{minutes} min ago"}, {minutes});
    }
    const hours = Math.floor(minutes / 60);
    if (hours < 24) {
        return hours === 1
            ? $t({defaultMessage: "An hour ago"})
            : $t({defaultMessage: "{hours} hours ago"}, {hours});
    }
    const days_old = calendar_days_between(date, now);
    if (days_old === 1) {
        return $t({defaultMessage: "Yesterday"});
    }
    if (days_old < 90) {
        return $t({defaultMessage: "{days_old} days ago"}, {days_old});
    }
    return intl.formatDate(date, {
        day: "numeric",
        month: "short",
        ...(date.getFullYear() !== now.getFullYear() && {year: "numeric"}),
    });
}

// The avatars a row shows, as the web app's get_avatars_context: all
// senders if they fit in five places, or else the four most recent
// and a count of the others.
export const max_avatars = 4;
export function avatars_of(sender_ids: readonly number[]): {
    shown: number[];
    others: number[];
} {
    if (sender_ids.length <= max_avatars + 1) {
        return {shown: [...sender_ids], others: []};
    }
    return {shown: sender_ids.slice(0, max_avatars), others: sender_ids.slice(max_avatars)};
}

// The tooltip of the count of other senders, as get_avatars_context:
// their names, most recent first, one per line, up to ten.
const max_other_names = 10;
export function other_senders_tooltip(
    other_ids: readonly number[],
    state: Pick<AppState, "users" | "muted_user_ids" | "realm">,
): string {
    const lines = other_ids
        .slice(0, max_other_names)
        .map((user_id) => get_display_full_name(user_id, state));
    if (other_ids.length > max_other_names) {
        lines.push(
            $t(
                {
                    defaultMessage:
                        "and {remaining_senders, plural, one {1 other} other {# others}}.",
                },
                {remaining_senders: other_ids.length - max_other_names},
            ),
        );
    }
    return lines.join("\n");
}

// The options of the folder filter, as the web app's
// folder_dropdown_widget.get_folder_filter_dropdown_options: any
// folder; channels in no folder, if the user can see one; then the
// folders that hold a channel the user can see, in their order.
export function folder_filter_options(
    state: Pick<AppState, "channels" | "unsubscribed_channels" | "channel_folders">,
): FolderFilter[] {
    const channels = [
        ...Object.values(state.channels),
        ...Object.values(state.unsubscribed_channels),
    ];
    const folder_ids = new Set(channels.map((channel) => channel.folder_id));
    const folders = Object.values(state.channel_folders)
        .filter((folder) => !folder.is_archived && folder_ids.has(folder.id))
        .toSorted((a, b) => a.order - b.order)
        .map((folder) => folder.id);
    const options: FolderFilter[] = ["any"];
    if (folder_ids.has(null)) {
        options.push("uncategorized");
    }
    return [...options, ...folders];
}

// Whether the folder filter shows, as channel_folders.user_has_folders:
// when a channel the user is subscribed to is in a folder.
export function user_has_folders(state: Pick<AppState, "channels">): boolean {
    return Object.values(state.channels).some((channel) => channel.folder_id !== null);
}
