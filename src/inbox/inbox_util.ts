// The rows of Inbox: the conversations with unread messages, as in
// zulip/zulip's web/src/inbox_ui.ts (Apache-2.0). Direct messages
// come first, then the channels, in folders: pinned channels first,
// then the organization's channel folders, if the user shows them,
// then the others.

import * as z from "zod/mini";

import {get_recipient_names} from "../people.ts";
import {read_user_setting} from "../settings/settings_data.ts";
import {subscribed_channel} from "../state/channel_info.ts";
import type {
    AppState,
    Channel,
    ChannelInfo,
    TopicSummary,
    VisibilityPolicy,
} from "../state/types.ts";
import {get_visibility_policy} from "../state/user_topics.ts";
import {get_final_topic_display_name, topic_key} from "../topics.ts";
import {name_key, strcmp} from "../util.ts";
import type {TopicsFilter} from "../views/views_util.ts";
import {topic_passes_filter} from "../views/views_util.ts";

import type {OpenedConversations} from "./opened_conversations.ts";

export type InboxDirectMessageRow = {
    // As pm_lookup_key_from_user_ids(): the other participants, sorted and
    // joined with ",", or the current user's own id.
    key: string;
    user_ids: number[];
    unread_count: number;
    has_unread_mention: boolean;
    latest_message_id: number;
};

export type InboxTopicRow = {
    // The channel id and the topic in lower case.
    key: string;
    channel_id: number;
    // The spelling of its newest unread message.
    topic: string;
    unread_count: number;
    has_unread_mention: boolean;
    latest_message_id: number;
    visibility_policy: VisibilityPolicy | undefined;
};

export type InboxChannel = {
    channel: Channel;
    // Of the topics the filters show.
    unread_count: number;
    has_unread_mention: boolean;
    topics: InboxTopicRow[];
};

export type InboxFolder = {
    // A channel folder's id, or the pinned or other channels.
    id: "pinned" | "other" | number;
    // A channel folder's name.
    name: string | undefined;
    unread_count: number;
    has_unread_mention: boolean;
    channels: InboxChannel[];
};

export type InboxData = {
    direct_messages: {
        // Of every conversation, not only those the search shows, as
        // in the web app.
        unread_count: number;
        has_unread_mention: boolean;
        rows: InboxDirectMessageRow[];
    };
    folders: InboxFolder[];
};

type InboxState = Pick<
    AppState,
    | "channels"
    | "archived_channels"
    | "users"
    | "current_user_id"
    | "muted_user_ids"
    | "user_topics"
    | "unread_channel_messages"
    | "unread_direct_messages"
    | "unread_mention_ids"
    | "realm"
    | "channel_folders"
    | "settings_data"
>;

// As inbox_ui.row_in_search_results: every word of the search is
// somewhere in the row's text.
export function matches_search(search: string, text: string): boolean {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const lower_text = text.toLowerCase();
    return words.every((word) => lower_text.includes(word));
}

function by_newest(a: {latest_message_id: number}, b: {latest_message_id: number}): number {
    return b.latest_message_id - a.latest_message_id;
}

// Every unread conversation, by its key.
type UnreadRows = {
    direct_messages: ReadonlyMap<string, InboxDirectMessageRow>;
    topics: ReadonlyMap<string, InboxTopicRow>;
};

// Goes through all unread messages, so views keep what it returns while
// only the filters change.
export function get_unread_rows(state: InboxState): UnreadRows {
    const mentioned = new Set(Object.keys(state.unread_mention_ids).map(Number));

    const conversations = new Map<string, InboxDirectMessageRow>();
    for (const [id_key, key] of Object.entries(state.unread_direct_messages)) {
        const message_id = Number(id_key);
        const row = conversations.get(key) ?? {
            key,
            user_ids: key.split(",").map(Number),
            unread_count: 0,
            has_unread_mention: false,
            latest_message_id: 0,
        };
        row.unread_count += 1;
        row.latest_message_id = Math.max(row.latest_message_id, message_id);
        if (mentioned.has(message_id)) {
            row.has_unread_mention = true;
        }
        conversations.set(key, row);
    }
    const topics = new Map<string, InboxTopicRow>();
    for (const [id_key, {stream_id, topic}] of Object.entries(state.unread_channel_messages)) {
        const message_id = Number(id_key);
        const key = topic_key(stream_id, topic);
        let row = topics.get(key);
        if (row === undefined) {
            row = {
                key,
                channel_id: stream_id,
                topic,
                unread_count: 0,
                has_unread_mention: false,
                latest_message_id: 0,
                visibility_policy: get_visibility_policy(state, stream_id, topic),
            };
            topics.set(key, row);
        }
        row.unread_count += 1;
        if (message_id > row.latest_message_id) {
            row.latest_message_id = message_id;
            row.topic = topic;
        }
        row.has_unread_mention ||= mentioned.has(message_id);
    }
    return {direct_messages: conversations, topics};
}

export function get_inbox_data(
    state: InboxState,
    filter: TopicsFilter,
    search: string,
    {
        unread_rows = get_unread_rows(state),
        opened = new Map(),
    }: {
        unread_rows?: UnreadRows;
        // Shown although they are read.
        opened?: OpenedConversations;
    } = {},
): InboxData {
    const unread_direct_messages = unread_rows.direct_messages.values().toArray();
    const conversations = new Map(unread_rows.direct_messages);
    const topics = new Map(unread_rows.topics);
    for (const [key, conversation] of opened) {
        if ("user_ids" in conversation && !conversations.has(key)) {
            conversations.set(key, {
                key,
                user_ids: conversation.user_ids,
                unread_count: 0,
                has_unread_mention: false,
                latest_message_id: conversation.latest_message_id,
            });
        }
    }
    const dm_rows = conversations
        .values()
        .filter((row) => matches_search(search, get_recipient_names(row.user_ids, state).join(",")))
        .toArray()
        .toSorted(by_newest);

    for (const [key, conversation] of opened) {
        if ("topic" in conversation && !topics.has(key)) {
            const {channel_id, topic, latest_message_id} = conversation;
            topics.set(key, {
                key,
                channel_id,
                topic,
                unread_count: 0,
                has_unread_mention: false,
                latest_message_id,
                visibility_policy: get_visibility_policy(state, channel_id, topic),
            });
        }
    }

    const channels = new Map<number, InboxChannel>();
    for (const row of topics.values()) {
        const channel = subscribed_channel(state, row.channel_id);
        if (
            channel === undefined ||
            !topic_passes_filter(state, filter, row.channel_id, row.topic) ||
            !matches_search(
                search,
                `${channel.name} ${get_final_topic_display_name(row.topic, state.realm)}`,
            )
        ) {
            continue;
        }
        let inbox_channel = channels.get(row.channel_id);
        if (inbox_channel === undefined) {
            inbox_channel = {channel, unread_count: 0, has_unread_mention: false, topics: []};
            channels.set(row.channel_id, inbox_channel);
        }
        inbox_channel.topics.push(row);
        inbox_channel.unread_count += row.unread_count;
        inbox_channel.has_unread_mention ||= row.has_unread_mention;
    }

    // As inbox_ui.get_sorted_stream_keys: muted channels last, then
    // by name.
    const sorted_channels = channels
        .values()
        .map((inbox_channel) => ({
            ...inbox_channel,
            topics: inbox_channel.topics.toSorted(by_newest),
        }))
        .toArray()
        .toSorted(
            (a, b) =>
                Number(a.channel.is_muted) - Number(b.channel.is_muted) ||
                strcmp(a.channel.name, b.channel.name),
        );
    // As inbox_ui.get_channel_folder_id: pinned channels, then the
    // channel folders, unless the user hides them, by their order,
    // then the other channels.
    const show_folders =
        read_user_setting(state.settings_data, "web_inbox_show_channel_folders", z.boolean()) ??
        true;
    const folder_of = (channel: Channel): InboxFolder["id"] => {
        if (channel.pin_to_top) {
            return "pinned";
        }
        if (
            !show_folders ||
            channel.folder_id === null ||
            state.channel_folders[channel.folder_id] === undefined
        ) {
            return "other";
        }
        return channel.folder_id;
    };
    const folder_rank = (id: InboxFolder["id"]): number => {
        if (id === "pinned") {
            return -Infinity;
        }
        if (id === "other") {
            return Infinity;
        }
        return state.channel_folders[id]!.order;
    };
    const folder_channels = new Map<InboxFolder["id"], InboxChannel[]>();
    for (const inbox_channel of sorted_channels) {
        const id = folder_of(inbox_channel.channel);
        let channels_in_folder = folder_channels.get(id);
        if (channels_in_folder === undefined) {
            channels_in_folder = [];
            folder_channels.set(id, channels_in_folder);
        }
        channels_in_folder.push(inbox_channel);
    }
    const folders: InboxFolder[] = folder_channels
        .entries()
        .map(([id, channels_in_folder]) => ({
            id,
            name: typeof id === "number" ? state.channel_folders[id]!.name : undefined,
            unread_count: channels_in_folder.reduce((sum, item) => sum + item.unread_count, 0),
            has_unread_mention: channels_in_folder.some((item) => item.has_unread_mention),
            channels: channels_in_folder,
        }))
        .toArray()
        .toSorted((a, b) => folder_rank(a.id) - folder_rank(b.id));

    return {
        direct_messages: {
            unread_count: unread_direct_messages.reduce((sum, row) => sum + row.unread_count, 0),
            has_unread_mention: unread_direct_messages.some((row) => row.has_unread_mention),
            rows: dm_rows,
        },
        folders,
    };
}

// The unread row of a conversation, if the filters show it.
export function find_unread_row(
    data: InboxData,
    key: string,
): InboxTopicRow | InboxDirectMessageRow | undefined {
    const row =
        data.direct_messages.rows.find((row) => row.key === key) ??
        data.folders
            .values()
            .flatMap((folder) => folder.channels)
            .flatMap((item) => item.topics)
            .find((row) => row.key === key);
    return row === undefined || row.unread_count === 0 ? undefined : row;
}

// The rows of the Inbox view of one channel: all of its topics,
// newest first, read or not, as the web app's InboxTopicListWidget.
// As there, the standard view shows the topics of a muted channel,
// leaving out only muted topics.
export function get_channel_view_rows(
    state: Pick<
        AppState,
        | "user_topics"
        | "unread_topic_counts"
        | "unread_channel_messages"
        | "unread_mention_ids"
        | "realm"
    >,
    channel: ChannelInfo,
    topics: readonly TopicSummary[],
    filter: TopicsFilter,
    search: string,
): InboxTopicRow[] {
    const channel_id = channel.stream_id;
    const mentioned_topics = new Set<string>();
    for (const id_key of Object.keys(state.unread_mention_ids)) {
        const message = state.unread_channel_messages[Number(id_key)];
        if (message?.stream_id === channel_id) {
            mentioned_topics.add(message.topic.toLowerCase());
        }
    }
    const unread_counts = state.unread_topic_counts[channel_id] ?? {};
    const rows: InboxTopicRow[] = [];
    for (const {topic, max_message_id} of topics) {
        const policy = get_visibility_policy(state, channel_id, topic);
        if (
            (filter === "followed_topics" && policy !== "followed") ||
            (filter === "unmuted_topics" && policy === "muted") ||
            !matches_search(
                search,
                `${channel.name} ${get_final_topic_display_name(topic, state.realm)}`,
            )
        ) {
            continue;
        }
        const lower_topic = topic.toLowerCase();
        rows.push({
            key: `${channel_id}:${lower_topic}`,
            channel_id,
            topic,
            unread_count: unread_counts[name_key(topic)] ?? 0,
            has_unread_mention: mentioned_topics.has(lower_topic),
            latest_message_id: max_message_id,
            visibility_policy: policy,
        });
    }
    return rows;
}
