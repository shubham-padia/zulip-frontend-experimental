// Unread counts for the left sidebar, as in zulip/zulip's
// web/src/unread.ts (Apache-2.0).

import type {AppState} from "../state/types.ts";

export type UnreadCounts = {
    // Keyed by channel id.
    channels: Map<number, number>;
    // Keyed by channel id, then by topic in lower case, since topics
    // that differ only in case are the same topic.
    topics: Map<number, Map<string, number>>;
    direct_messages: number;
};

export function get_unread_counts(
    state: Pick<AppState, "messages" | "unread_channel_messages" | "unread_message_ids">,
): UnreadCounts {
    const counts: UnreadCounts = {channels: new Map(), topics: new Map(), direct_messages: 0};
    for (const key of Object.keys(state.unread_message_ids)) {
        const message_id = Number(key);
        const message = state.messages[message_id];
        const location =
            state.unread_channel_messages[message_id] ??
            (message?.type === "stream" ? message : undefined);
        if (location === undefined) {
            counts.direct_messages += 1;
            continue;
        }
        const {stream_id} = location;
        counts.channels.set(stream_id, (counts.channels.get(stream_id) ?? 0) + 1);
        let topic_counts = counts.topics.get(stream_id);
        if (topic_counts === undefined) {
            topic_counts = new Map();
            counts.topics.set(stream_id, topic_counts);
        }
        const topic_key = location.topic.toLowerCase();
        topic_counts.set(topic_key, (topic_counts.get(topic_key) ?? 0) + 1);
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

// The Combined feed count leaves out muted channels, and channels the
// user is not subscribed to, as Zulip's home_unread_messages does.
export function combined_feed_unread_count(
    counts: UnreadCounts,
    channels: AppState["channels"],
): number {
    let count = counts.direct_messages;
    for (const [channel_id, channel_count] of counts.channels) {
        const channel = channels[channel_id];
        if (channel !== undefined && !channel.is_muted) {
            count += channel_count;
        }
    }
    return count;
}
