// Unread counts, as in zulip/zulip's web/src/unread.ts (Apache-2.0).
// The left sidebar, Inbox, Recent conversations and the browser
// tab's title all count from here.

import type {Accessor} from "solid-js";
import {createMemo, createRoot, runWithOwner} from "solid-js";

import type {AppState, DesktopIconCountDisplay, StreamUnreadsCountDisplayPolicy} from "./types.ts";
import {get_visibility_policy, is_topic_visible_in_home} from "./user_topics.ts";

// As the web app's StreamCountInfo. A channel's unmuted unread
// messages are those that the combined feed shows: in a channel that
// is not muted, those outside muted topics; in a muted channel, those
// in unmuted or followed topics. The others are muted.
export type ChannelUnreadInfo = {
    unmuted_count: number;
    muted_count: number;
    // In followed topics, which are also counted as unmuted.
    followed_count: number;
    is_muted: boolean;
};

export type UnreadCounts = {
    // The channels the user is subscribed to, keyed by channel id. As
    // in the web app, the unread messages of other channels are kept,
    // in case the user subscribes again, but not counted.
    channels: Map<number, ChannelUnreadInfo>;
    // Keyed by channel id, then by topic in lower case, since topics
    // that differ only in case are the same topic.
    topics: Map<number, Map<string, number>>;
    direct_messages: number;
    // As the web app's home_unread_messages: what the combined feed
    // shows, which is every unread direct message and the unmuted
    // unread messages of subscribed channels.
    combined_feed: number;
    // The unread messages of followed topics in subscribed channels.
    followed_topics: number;
};

type CountsState = Pick<
    AppState,
    "channels" | "user_topics" | "unread_direct_message_count" | "unread_topic_counts"
>;

// Reads only the counts the state keeps, so that a computation of
// the counts tracks one value per topic rather than every unread
// message.
export function get_unread_counts(state: CountsState): UnreadCounts {
    const counts: UnreadCounts = {
        channels: new Map(),
        topics: new Map(),
        direct_messages: state.unread_direct_message_count,
        combined_feed: state.unread_direct_message_count,
        followed_topics: 0,
    };
    for (const [channel_key, topic_counts] of Object.entries(state.unread_topic_counts)) {
        const channel_id = Number(channel_key);
        const topics = new Map(Object.entries(topic_counts));
        counts.topics.set(channel_id, topics);
        const channel = state.channels[channel_id];
        if (channel === undefined) {
            continue;
        }
        const info: ChannelUnreadInfo = {
            unmuted_count: 0,
            muted_count: 0,
            followed_count: 0,
            is_muted: channel.is_muted,
        };
        for (const [topic, count] of topics) {
            if (get_visibility_policy(state, channel_id, topic) === "followed") {
                info.followed_count += count;
            }
            if (is_topic_visible_in_home(state, channel_id, topic)) {
                info.unmuted_count += count;
            } else {
                info.muted_count += count;
            }
        }
        counts.channels.set(channel_id, info);
        counts.combined_feed += info.unmuted_count;
        counts.followed_topics += info.followed_count;
    }
    return counts;
}

// Every unread message of a subscribed channel, muted or not, as
// Inbox and the channel's menu count them.
export function channel_unread_count(counts: UnreadCounts, channel_id: number): number {
    const info = counts.channels.get(channel_id);
    return info === undefined ? 0 : info.unmuted_count + info.muted_count;
}

export function topic_unread_count(
    counts: UnreadCounts,
    channel_id: number,
    topic: string,
): number {
    return counts.topics.get(channel_id)?.get(topic.toLowerCase()) ?? 0;
}

// As topic_unread_count, read from the state, so that a computation
// tracks only the one topic's count rather than all the counts.
export function stored_topic_unread_count(
    state: Pick<AppState, "unread_topic_counts">,
    channel_id: number,
    topic: string,
): number {
    return state.unread_topic_counts[channel_id]?.[topic.toLowerCase()] ?? 0;
}

// A left sidebar section's count, as the web app's
// stream_list.update_dom_unread_counts_in_section: the unmuted unread
// messages of its channels, or the muted ones if there are no others.
export function section_unread_count(counts: UnreadCounts, channel_ids: number[]): number {
    let unmuted = 0;
    let muted = 0;
    for (const channel_id of channel_ids) {
        const info = counts.channels.get(channel_id);
        unmuted += info?.unmuted_count ?? 0;
        muted += info?.muted_count ?? 0;
    }
    return unmuted > 0 ? unmuted : muted;
}

export function combined_feed_unread_count(counts: UnreadCounts): number {
    return counts.combined_feed;
}

// What the unread mentions add to the counts: the unread messages in
// unread_mention_ids, which follows the web app's rule for which
// mentions count.
export type MentionCounts = {
    count: number;
    // Of the mentions, those in direct messages and in followed
    // topics, so that a count of direct messages, mentions and
    // followed topics counts each message once.
    direct_message_count: number;
    followed_topic_count: number;
    // The subscribed channels with a mention, and those with a
    // mention outside their muted topics, as the web app's
    // get_streams_with_unread_mentions and
    // get_streams_with_unmuted_mentions.
    channels: Set<number>;
    unmuted_channels: Set<number>;
};

export function get_mention_counts(
    state: Pick<
        AppState,
        "channels" | "user_topics" | "unread_mention_ids" | "unread_channel_messages"
    >,
): MentionCounts {
    const counts: MentionCounts = {
        count: 0,
        direct_message_count: 0,
        followed_topic_count: 0,
        channels: new Set(),
        unmuted_channels: new Set(),
    };
    for (const message_key of Object.keys(state.unread_mention_ids)) {
        counts.count += 1;
        const place = state.unread_channel_messages[Number(message_key)];
        if (place === undefined) {
            counts.direct_message_count += 1;
            continue;
        }
        const {stream_id, topic} = place;
        if (get_visibility_policy(state, stream_id, topic) === "followed") {
            counts.followed_topic_count += 1;
        }
        if (state.channels[stream_id] === undefined) {
            continue;
        }
        counts.channels.add(stream_id);
        if (is_topic_visible_in_home(state, stream_id, topic)) {
            counts.unmuted_channels.add(stream_id);
        }
    }
    return counts;
}

// How the left sidebar shows a channel's unread count, as the web
// app's stream_list.update_count_in_dom. count is 0 for none. A
// masked count shows as a dot, and as its number on hover.
export type ChannelCountDisplay = {count: number; masked: boolean};

export function channel_count_display(
    counts: UnreadCounts,
    mentions: MentionCounts,
    channel_id: number,
    policy: StreamUnreadsCountDisplayPolicy,
): ChannelCountDisplay {
    const info = counts.channels.get(channel_id);
    if (info === undefined) {
        return {count: 0, masked: false};
    }
    let count = 0;
    if (info.unmuted_count > 0) {
        count = info.unmuted_count;
    } else if (info.muted_count > 0) {
        // A channel that is not muted shows its muted unread messages
        // only when they mention the user, so that the mention is not
        // shown without a count.
        const only_muted_mention =
            mentions.channels.has(channel_id) && !mentions.unmuted_channels.has(channel_id);
        if (info.is_muted || only_muted_mention) {
            count = info.muted_count;
        }
    }
    return {count, masked: count > 0 && should_mask_unread_count(info, policy)};
}

// As the web app's settings_data.should_mask_unread_count.
function should_mask_unread_count(
    info: ChannelUnreadInfo,
    policy: StreamUnreadsCountDisplayPolicy,
): boolean {
    if (policy === "no_channels") {
        return true;
    }
    return policy === "unmuted_channels" && info.is_muted && info.unmuted_count === 0;
}

// The count in the browser tab's title, as the web app's
// calculate_notifiable_count for the desktop_icon_count_display
// setting.
export function notifiable_unread_count(
    counts: UnreadCounts,
    mentions: MentionCounts,
    setting: DesktopIconCountDisplay,
): number {
    const dm_mention_count =
        mentions.count + counts.direct_messages - mentions.direct_message_count;
    if (setting === "all_messages") {
        return counts.combined_feed;
    }
    if (setting === "dm_mention_followed_topic") {
        return dm_mention_count + counts.followed_topics - mentions.followed_topic_count;
    }
    return setting === "dm_mention" ? dm_mention_count : 0;
}

function count_prefix(count: number): string {
    return count > 0 ? `(${count}) ` : "";
}

// The "(3) " that starts the browser tab's title, or "" for none.
export function tab_title_unread_prefix(
    state: CountsState &
        Pick<AppState, "unread_mention_ids" | "unread_channel_messages" | "user_settings">,
): string {
    return count_prefix(
        notifiable_unread_count(
            get_unread_counts(state),
            get_mention_counts(state),
            state.user_settings.desktop_icon_count_display,
        ),
    );
}

// A store's counts, memoized once for all their readers: the left
// sidebar, the browser tab's title and its icon. Each count reads
// one value per unread topic or mention, so that computing it in
// each reader would track thousands of values several times over.
export type SharedUnreadCounts = {
    counts: Accessor<UnreadCounts>;
    mentions: Accessor<MentionCounts>;
    // As notifiable_unread_count.
    notifiable_count: Accessor<number>;
    // As tab_title_unread_prefix.
    tab_title_prefix: Accessor<string>;
};

const shared_counts = new WeakMap<AppState, SharedUnreadCounts>();

export function shared_unread_counts(state: AppState): SharedUnreadCounts {
    let shared = shared_counts.get(state);
    if (shared === undefined) {
        // Owned by no component, so that the counts outlive the
        // first one to read them; they go with the store.
        shared = runWithOwner(null, () =>
            createRoot(() => {
                const counts = createMemo(() => get_unread_counts(state));
                const mentions = createMemo(() => get_mention_counts(state));
                const notifiable_count = createMemo(() =>
                    notifiable_unread_count(
                        counts(),
                        mentions(),
                        state.user_settings.desktop_icon_count_display,
                    ),
                );
                const tab_title_prefix = createMemo(() => count_prefix(notifiable_count()));
                return {counts, mentions, notifiable_count, tab_title_prefix};
            }),
        );
        shared_counts.set(state, shared);
    }
    return shared;
}
