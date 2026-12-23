// Unread counts, as in zulip/zulip's web/src/unread.ts (Apache-2.0).
// The left sidebar, Inbox, Recent conversations and the browser
// tab's title all count from here.

import type {Accessor} from "solid-js";
import {createMemo, createRoot, runWithOwner} from "solid-js";

import {lower_same, name_key} from "../util.ts";

import type {AppState, DesktopIconCountDisplay, StreamUnreadsCountDisplayPolicy} from "./types.ts";
import {is_topic_followed, is_topic_visible_in_home} from "./user_topics.ts";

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
export function get_counts(state: CountsState): UnreadCounts {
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
            if (is_topic_followed(state, channel_id, topic)) {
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

export function num_unread_for_topic(
    counts: UnreadCounts,
    channel_id: number,
    topic: string,
): number {
    return counts.topics.get(channel_id)?.get(name_key(topic)) ?? 0;
}

export function combined_feed_unread_count(counts: UnreadCounts): number {
    return counts.combined_feed;
}

type MentionPlacesState = Pick<AppState, "unread_mention_ids" | "unread_channel_messages">;

// The lower-case topics of a channel that have unread messages that
// mention the user.
export function get_topics_with_unread_mentions(
    state: MentionPlacesState,
    channel_id: number,
): Set<string> {
    const topics = new Set<string>();
    for (const message_id of Object.keys(state.unread_mention_ids)) {
        const place = state.unread_channel_messages[Number(message_id)];
        if (place?.stream_id === channel_id) {
            topics.add(place.topic.toLowerCase());
        }
    }
    return topics;
}

export function topic_has_any_unread_mentions(
    state: MentionPlacesState,
    channel_id: number,
    topic: string,
): boolean {
    return Object.keys(state.unread_mention_ids).some((message_id) => {
        const place = state.unread_channel_messages[Number(message_id)];
        return place?.stream_id === channel_id && lower_same(place.topic, topic);
    });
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
        if (is_topic_followed(state, stream_id, topic)) {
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

// How the left sidebar shows the unread messages of a channel or a
// section, as the web app's stream_list.update_count_in_dom and
// update_section_unread_count.
export type CountDisplay = {
    // 0 for none.
    count: number;
    // A masked count shows as a dot, and as its number on hover.
    is_masked: boolean;
    // Whether only muted unread messages are counted.
    is_muted: boolean;
    // "muted" when only muted messages mention the user.
    mention: "none" | "muted" | "unmuted";
};

function make_count_display(
    count: number,
    is_muted: boolean,
    policy: StreamUnreadsCountDisplayPolicy,
    mention: CountDisplay["mention"],
): CountDisplay {
    // As the web app's settings_data.should_mask_unread_count.
    const is_masked =
        count > 0 && (policy === "no_channels" || (policy === "unmuted_channels" && is_muted));
    return {count, is_masked, is_muted: count > 0 && is_muted, mention};
}

function mention_display(
    mentions: MentionCounts,
    channel_ids: readonly number[],
): CountDisplay["mention"] {
    if (channel_ids.some((channel_id) => mentions.unmuted_channels.has(channel_id))) {
        return "unmuted";
    }
    return channel_ids.some((channel_id) => mentions.channels.has(channel_id)) ? "muted" : "none";
}

export function channel_count_display(
    counts: UnreadCounts,
    mentions: MentionCounts,
    channel_id: number,
    policy: StreamUnreadsCountDisplayPolicy,
): CountDisplay {
    const info = counts.channels.get(channel_id);
    const mention = mention_display(mentions, [channel_id]);
    if (info === undefined) {
        return make_count_display(0, false, policy, mention);
    }
    if (info.unmuted_count > 0) {
        return make_count_display(info.unmuted_count, false, policy, mention);
    }
    // A channel that is not muted shows its muted unread messages only
    // when they mention the user, so that the mention is not shown
    // without a count. Only a muted channel's are masked.
    if (!info.is_muted) {
        const count = mention === "muted" ? info.muted_count : 0;
        const is_masked = count > 0 && policy === "no_channels";
        return {count, is_masked, is_muted: count > 0, mention};
    }
    return make_count_display(info.muted_count, true, policy, mention);
}

// The unmuted unread messages of the section's channels, or the muted
// ones if there are no others.
export function section_count_display(
    counts: UnreadCounts,
    mentions: MentionCounts,
    channel_ids: readonly number[],
    policy: StreamUnreadsCountDisplayPolicy,
): CountDisplay {
    let unmuted = 0;
    let muted = 0;
    for (const channel_id of channel_ids) {
        const info = counts.channels.get(channel_id);
        unmuted += info?.unmuted_count ?? 0;
        muted += info?.muted_count ?? 0;
    }
    const mention = mention_display(mentions, channel_ids);
    return unmuted > 0
        ? make_count_display(unmuted, false, policy, mention)
        : make_count_display(muted, true, policy, mention);
}

export function is_same_count_display(a: CountDisplay, b: CountDisplay): boolean {
    return (
        a.count === b.count &&
        a.is_masked === b.is_masked &&
        a.is_muted === b.is_muted &&
        a.mention === b.mention
    );
}

// The count in the browser tab's title, as the web app's
// calculate_notifiable_count for the desktop_icon_count_display
// setting.
export function calculate_notifiable_count(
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
        calculate_notifiable_count(
            get_counts(state),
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
    // As calculate_notifiable_count.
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
                const counts = createMemo(() => get_counts(state));
                const mentions = createMemo(() => get_mention_counts(state));
                const notifiable_count = createMemo(() =>
                    calculate_notifiable_count(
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
