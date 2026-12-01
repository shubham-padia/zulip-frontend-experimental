// The rows of Inbox: the conversations with unread messages, as in
// zulip/zulip's web/src/inbox_ui.ts (Apache-2.0). Direct messages
// come first, then the channels, in folders: pinned channels first,
// then the others.

import {get_recipient_names} from "../people.ts";
import type {
    AppState,
    Channel,
    ChannelInfo,
    TopicSummary,
    VisibilityPolicy,
} from "../state/types.ts";
import {get_visibility_policy} from "../state/user_topics.ts";
import {strcmp} from "../typeahead/typeahead.ts";
import type {TopicsFilter} from "../views/views_util.ts";
import {topic_passes_filter} from "../views/views_util.ts";

export type InboxDirectMessageRow = {
    // As direct_message_key(): the other participants, sorted and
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
    id: "pinned" | "other";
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
    | "users"
    | "current_user_id"
    | "user_topics"
    | "unread_channel_messages"
    | "unread_direct_messages"
    | "unread_mention_ids"
    | "realm"
>;

// As inbox_ui.row_in_search_results: every word of the search is
// somewhere in the row's text.
export function matches_search(search: string, text: string): boolean {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const lower_text = text.toLowerCase();
    return words.every((word) => lower_text.includes(word));
}

export function topic_display_name(topic: string, state: Pick<AppState, "realm">): string {
    return topic === "" ? state.realm.realm_empty_topic_display_name : topic;
}

function by_newest(a: {latest_message_id: number}, b: {latest_message_id: number}): number {
    return b.latest_message_id - a.latest_message_id;
}

export function get_inbox_data(state: InboxState, filter: TopicsFilter, search: string): InboxData {
    const mentioned = new Set(Object.keys(state.unread_mention_ids).map(Number));

    const conversations = new Map<string, InboxDirectMessageRow>();
    let direct_message_count = 0;
    let direct_message_mention = false;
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
            direct_message_mention = true;
        }
        direct_message_count += 1;
        conversations.set(key, row);
    }
    const dm_rows = conversations
        .values()
        .filter((row) => matches_search(search, get_recipient_names(row.user_ids, state).join(",")))
        .toArray()
        .toSorted(by_newest);

    const topics = new Map<string, InboxTopicRow>();
    for (const [id_key, {stream_id, topic}] of Object.entries(state.unread_channel_messages)) {
        const message_id = Number(id_key);
        const key = `${stream_id}:${topic.toLowerCase()}`;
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

    const channels = new Map<number, InboxChannel>();
    for (const row of topics.values()) {
        const channel = state.channels[row.channel_id];
        if (
            channel === undefined ||
            !topic_passes_filter(state, filter, row.channel_id, row.topic) ||
            !matches_search(search, `${channel.name} ${topic_display_name(row.topic, state)}`)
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
    const folders: InboxFolder[] = [];
    const folder_ids: InboxFolder["id"][] = ["pinned", "other"];
    for (const id of folder_ids) {
        const pinned = id === "pinned";
        const folder_channels = sorted_channels.filter(
            (inbox_channel) => inbox_channel.channel.pin_to_top === pinned,
        );
        if (folder_channels.length > 0) {
            folders.push({
                id,
                unread_count: folder_channels.reduce((sum, item) => sum + item.unread_count, 0),
                has_unread_mention: folder_channels.some((item) => item.has_unread_mention),
                channels: folder_channels,
            });
        }
    }

    return {
        direct_messages: {
            unread_count: direct_message_count,
            has_unread_mention: direct_message_mention,
            rows: dm_rows,
        },
        folders,
    };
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
            !matches_search(search, `${channel.name} ${topic_display_name(topic, state)}`)
        ) {
            continue;
        }
        const lower_topic = topic.toLowerCase();
        rows.push({
            key: `${channel_id}:${lower_topic}`,
            channel_id,
            topic,
            unread_count: unread_counts[lower_topic] ?? 0,
            has_unread_mention: mentioned_topics.has(lower_topic),
            latest_message_id: max_message_id,
            visibility_policy: policy,
        });
    }
    return rows;
}
