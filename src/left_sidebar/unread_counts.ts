// Unread counts for the left sidebar, as in zulip/zulip's
// web/src/unread.ts (Apache-2.0).

import type {AppState} from "../state/types.ts";
import {is_topic_visible_in_home} from "../state/user_topics.ts";

export type UnreadCounts = {
    // Keyed by channel id.
    channels: Map<number, number>;
    // Keyed by channel id, then by topic in lower case, since topics
    // that differ only in case are the same topic.
    topics: Map<number, Map<string, number>>;
    direct_messages: number;
};

// Reads the per-topic counts the state keeps, and only the number
// of unread ids, so that a computation of the counts tracks a few
// values rather than every unread message.
export function get_unread_counts(
    state: Pick<AppState, "unread_channel_messages" | "unread_message_ids" | "unread_topic_counts">,
): UnreadCounts {
    const counts: UnreadCounts = {
        channels: new Map(),
        topics: new Map(),
        // Every unread message that is not a channel message.
        direct_messages:
            Object.keys(state.unread_message_ids).length -
            Object.keys(state.unread_channel_messages).length,
    };
    for (const [channel_key, topic_counts] of Object.entries(state.unread_topic_counts)) {
        const channel_id = Number(channel_key);
        const topics = new Map(Object.entries(topic_counts));
        counts.topics.set(channel_id, topics);
        counts.channels.set(
            channel_id,
            topics.values().reduce((sum, count) => sum + count, 0),
        );
    }
    return counts;
}

export function channel_unread_count(counts: UnreadCounts, channel_id: number): number {
    return counts.channels.get(channel_id) ?? 0;
}

export function topic_unread_count(
    counts: UnreadCounts,
    channel_id: number,
    topic: string,
): number {
    return counts.topics.get(channel_id)?.get(topic.toLowerCase()) ?? 0;
}

// The Combined feed count, as Zulip's home_unread_messages: direct
// messages, and the topics of subscribed channels that the combined
// feed shows, which leaves out muted topics, and the topics of muted
// channels that are not unmuted or followed.
export function combined_feed_unread_count(
    counts: UnreadCounts,
    state: Pick<AppState, "channels" | "user_topics">,
): number {
    let count = counts.direct_messages;
    for (const [channel_id, topic_counts] of counts.topics) {
        if (state.channels[channel_id] === undefined) {
            continue;
        }
        for (const [topic, topic_count] of topic_counts) {
            if (is_topic_visible_in_home(state, channel_id, topic)) {
                count += topic_count;
            }
        }
    }
    return count;
}
