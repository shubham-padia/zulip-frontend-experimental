// Which topics the left sidebar shows under the current channel,
// adapted from zulip/zulip's web/src/topic_list_data.ts (Apache-2.0).

import type {TopicSummary} from "../state/types.ts";

// The most recent topics are shown even when read.
const MAX_TOPICS = 6;
// Older topics with unread messages are shown until the list has
// this many topics.
const MAX_TOPICS_WITH_UNREAD = 10;

export type TopicListItem = {
    topic: string;
    unread_count: number;
    is_active: boolean;
};

// Takes the channel's topics newest first, and the current topic, if
// any. The current topic is always shown, even when it has no
// messages yet.
export function get_topic_list(
    topics: TopicSummary[],
    active_topic: string | undefined,
    unread_count: (topic: string) => number,
): TopicListItem[] {
    const active_key = active_topic?.toLowerCase();
    const topic_names = topics.map((summary) => summary.topic);
    if (
        active_topic !== undefined &&
        topic_names.every((topic) => topic.toLowerCase() !== active_key)
    ) {
        topic_names.unshift(active_topic);
    }

    const items: TopicListItem[] = [];
    for (const topic of topic_names) {
        const count = unread_count(topic);
        const is_active = topic.toLowerCase() === active_key;
        if (
            is_active ||
            items.length < MAX_TOPICS ||
            (count > 0 && items.length < MAX_TOPICS_WITH_UNREAD)
        ) {
            items.push({topic, unread_count: count, is_active});
        }
    }
    return items;
}
