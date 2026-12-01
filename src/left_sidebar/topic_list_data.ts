// Which topics the left sidebar shows under the current channel,
// adapted from zulip/zulip's web/src/topic_list_data.ts (Apache-2.0).

import type {TopicSummary} from "../state/types.ts";

import {name_matches_search_term} from "./channel_sort.ts";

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

export type TopicList = {
    items: TopicListItem[];
    // Whether some topics are left out until all are shown.
    has_more: boolean;
    // The unread messages of the topics left out, not counting muted
    // topics.
    more_unread_count: number;
};

export type TopicListOptions = {
    // The current topic, if any. It is always shown, even when it has
    // no messages yet.
    active_topic: string | undefined;
    unread_count: (topic: string) => number;
    is_muted: (topic: string) => boolean;
    // Shows every topic, as Zulip's "Show all topics" does.
    show_all: boolean;
    // The left sidebar's filter, which shows only matching topics.
    search_term: string;
    // How the empty topic is named, for matching it.
    empty_topic_display_name: string;
};

// Whether a topic's name, or the empty topic's display name, matches
// the left sidebar's filter.
export function topic_matches_search_term(
    topic: string,
    search_term: string,
    empty_topic_display_name: string,
): boolean {
    return name_matches_search_term(topic === "" ? empty_topic_display_name : topic, search_term);
}

// Takes the channel's topics newest first. Unless all topics are
// shown, muted topics are left out, as are older read topics.
export function get_topic_list(topics: TopicSummary[], options: TopicListOptions): TopicList {
    const active_key = options.active_topic?.toLowerCase();
    let topic_names = topics.map((summary) => summary.topic);
    if (
        options.active_topic !== undefined &&
        topic_names.every((topic) => topic.toLowerCase() !== active_key)
    ) {
        topic_names.unshift(options.active_topic);
    }
    if (options.search_term !== "") {
        topic_names = topic_names.filter(
            (topic) =>
                topic.toLowerCase() === active_key ||
                topic_matches_search_term(
                    topic,
                    options.search_term,
                    options.empty_topic_display_name,
                ),
        );
    }
    const show_all = options.show_all || options.search_term !== "";

    const items: TopicListItem[] = [];
    let more_unread_count = 0;
    for (const topic of topic_names) {
        const count = options.unread_count(topic);
        const is_active = topic.toLowerCase() === active_key;
        // Whether a topic is muted is looked up only where it matters,
        // since a channel may have thousands of topics.
        if (show_all || is_active) {
            items.push({topic, unread_count: count, is_active});
        } else if (
            items.length < MAX_TOPICS ||
            (count > 0 && items.length < MAX_TOPICS_WITH_UNREAD)
        ) {
            if (!options.is_muted(topic)) {
                items.push({topic, unread_count: count, is_active});
            }
        } else if (count > 0 && !options.is_muted(topic)) {
            more_unread_count += count;
        }
    }
    return {items, has_more: items.length < topic_names.length, more_unread_count};
}
