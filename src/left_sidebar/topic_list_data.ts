// Which topics the left sidebar shows under the current channel,
// adapted from zulip/zulip's web/src/topic_list_data.ts (Apache-2.0).

import {is_resolved} from "../resolved_topic.ts";
import type {TopicSummary, VisibilityPolicy} from "../state/types.ts";

import {name_matches_search_term} from "./channel_sort.ts";

// The most recent topics are shown even when read.
const MAX_TOPICS = 6;
// Older topics with unread messages are shown until the list has
// this many topics.
const MAX_TOPICS_WITH_UNREAD = 10;

// The filters that the zoomed-in topic list's filter offers, by
// their search syntax, as Zulip's topic_filter_pill.ts.
export const topic_state_filters = [
    "-is:resolved",
    "is:resolved",
    "is:followed",
    "-is:followed",
] as const;
export type TopicStateFilter = (typeof topic_state_filters)[number];

export type TopicListItem = {
    topic: string;
    // Undefined for a topic without messages, which is open.
    latest_message_id: number | undefined;
    unread_count: number;
    is_active: boolean;
    // The user's own policy for the topic. In a muted channel, a
    // topic is shown as muted unless it is unmuted or followed.
    is_muted: boolean;
    is_followed: boolean;
    is_unmuted_or_followed: boolean;
    contains_unread_mention: boolean;
};

export type TopicList = {
    items: TopicListItem[];
    // Whether some topics are left out until all are shown.
    has_more: boolean;
    // The unread messages of the topics left out. In a muted channel
    // whose left-out unread messages are all in muted topics, these
    // are counted, and more_unread_count_muted says so; otherwise
    // muted topics are not counted.
    more_unread_count: number;
    more_unread_count_muted: boolean;
    // Whether a topic left out has an unread message that mentions
    // the user. Mentions count even in muted topics.
    more_has_unread_mention: boolean;
};

export type TopicListOptions = {
    // The current topic, if any. It is always shown, even when it has
    // no messages yet.
    active_topic: string | undefined;
    unread_count: (topic: string) => number;
    visibility_policy: (topic: string) => VisibilityPolicy | undefined;
    channel_is_muted: boolean;
    // In lower case.
    topics_with_unread_mentions: ReadonlySet<string>;
    // Shows every topic, muted ones too, as Zulip's zoomed-in topic
    // list.
    zoomed: boolean;
    // A filter, which shows only matching topics.
    search_term: string;
    topic_state_filter?: TopicStateFilter | undefined;
    // How the empty topic is named, for matching it.
    empty_topic_display_name: string;
};

// The filters to suggest for what the user typed in the zoomed-in
// topic list's filter, as Zulip's topic_filter_pill.ts: only once
// the text has a colon, as in "is:", and only the filters that the
// text starts, leaving out the "-" for the negated ones. The current
// filter is left out, and so is "unfollowed" unless the text starts
// with "-is". The resolved filters are offered only when the channel
// has resolved topics.
export function matching_topic_state_filters(
    query: string,
    current: TopicStateFilter | undefined,
    allow_resolved_filters: boolean,
): TopicStateFilter[] {
    const lower_query = query.toLowerCase();
    if (!lower_query.includes(":")) {
        return [];
    }
    return topic_state_filters.filter(
        (filter) =>
            filter !== current &&
            (allow_resolved_filters || !filter.endsWith("resolved")) &&
            (filter !== "-is:followed" || query.startsWith("-is")) &&
            (filter.startsWith(lower_query) ||
                (filter.startsWith("-") && filter.slice(1).startsWith(lower_query))),
    );
}

const topic_search_prefix = "topic:";

// What a filter that starts with "topic:" looks for in the topics of
// every channel, or undefined for another filter.
export function parse_topic_search(filter: string): string | undefined {
    return filter.toLowerCase().startsWith(topic_search_prefix)
        ? filter.slice(topic_search_prefix.length).trim()
        : undefined;
}

export function make_topic_search(term: string): string {
    return `${topic_search_prefix} ${term}`;
}

// Whether to offer to search all topics for what the user typed, as
// Zulip's should_show_topic_search_hint.
export function offers_topic_search(filter: string): boolean {
    return filter.length >= 2 && parse_topic_search(filter) === undefined;
}

// Whether a topic's name, or the empty topic's display name, matches
// the left sidebar's filter.
export function topic_matches_search_term(
    topic: string,
    search_term: string,
    empty_topic_display_name: string,
): boolean {
    return name_matches_search_term(topic === "" ? empty_topic_display_name : topic, search_term);
}

function matches_topic_state_filter(
    topic: string,
    filter: TopicStateFilter,
    policy: VisibilityPolicy | undefined,
): boolean {
    switch (filter) {
        case "is:resolved":
            return is_resolved(topic);
        case "-is:resolved":
            return !is_resolved(topic);
        case "is:followed":
            return policy === "followed";
    }
    return policy !== "followed";
}

// The topic names to choose from, newest first, as Zulip's
// get_filtered_topic_names: a current topic with no messages comes
// first, and filters leave out topics that do not match.
function get_filtered_topic_names(
    topics: readonly TopicSummary[],
    options: TopicListOptions,
): string[] {
    const active_key = options.active_topic?.toLowerCase();
    let topic_names = topics.map((summary) => summary.topic);
    if (
        options.active_topic !== undefined &&
        topic_names.every((topic) => topic.toLowerCase() !== active_key)
    ) {
        topic_names.unshift(options.active_topic);
    }
    if (options.search_term !== "") {
        topic_names = topic_names.filter((topic) =>
            topic_matches_search_term(topic, options.search_term, options.empty_topic_display_name),
        );
    }
    const state_filter = options.topic_state_filter;
    if (state_filter !== undefined) {
        topic_names = topic_names.filter((topic) =>
            matches_topic_state_filter(topic, state_filter, options.visibility_policy(topic)),
        );
    }
    return topic_names;
}

// Takes the channel's topics newest first. Unless zoomed in, muted
// topics are left out, as are older read topics; in a muted channel,
// the unmuted and followed topics come first.
export function get_topic_list(
    topics: readonly TopicSummary[],
    options: TopicListOptions,
): TopicList {
    const active_key = options.active_topic?.toLowerCase();
    let topic_names = get_filtered_topic_names(topics, options);
    const is_unmuted_or_followed = (topic: string): boolean => {
        const policy = options.visibility_policy(topic);
        return policy === "unmuted" || policy === "followed";
    };
    if (!options.zoomed && options.channel_is_muted) {
        topic_names = [
            ...topic_names.filter((topic) => is_unmuted_or_followed(topic)),
            ...topic_names.filter((topic) => !is_unmuted_or_followed(topic)),
        ];
    }

    const latest_message_ids = new Map(
        topics.map(({topic, max_message_id}) => [topic, max_message_id]),
    );
    const items: TopicListItem[] = [];
    let more_unmuted_unreads = 0;
    let more_muted_unreads = 0;
    let more_has_unread_mention = false;
    for (const topic of topic_names) {
        const unread_count = options.unread_count(topic);
        const is_active = topic.toLowerCase() === active_key;
        const contains_unread_mention = options.topics_with_unread_mentions.has(
            topic.toLowerCase(),
        );
        // A channel may have thousands of topics, so a read topic
        // left out is not looked at further.
        const fits =
            options.zoomed ||
            is_active ||
            items.length < MAX_TOPICS ||
            (unread_count > 0 && items.length < MAX_TOPICS_WITH_UNREAD);
        if (!fits && unread_count === 0) {
            continue;
        }
        const policy = options.visibility_policy(topic);
        const is_muted = policy === "muted";
        if (options.zoomed || is_active || (fits && !is_muted)) {
            items.push({
                topic,
                latest_message_id: latest_message_ids.get(topic),
                unread_count,
                is_active,
                is_muted,
                is_followed: policy === "followed",
                is_unmuted_or_followed: policy === "unmuted" || policy === "followed",
                contains_unread_mention,
            });
            continue;
        }
        if (is_muted) {
            more_muted_unreads += unread_count;
        } else {
            more_unmuted_unreads += unread_count;
        }
        more_has_unread_mention ||= contains_unread_mention;
    }
    const more_unread_count_muted =
        options.channel_is_muted && more_unmuted_unreads === 0 && more_muted_unreads > 0;
    return {
        items,
        has_more: items.length < topic_names.length,
        more_unread_count: more_unread_count_muted ? more_muted_unreads : more_unmuted_unreads,
        more_unread_count_muted,
        more_has_unread_mention,
    };
}
