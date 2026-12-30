// Where the n and p keys go: the next topic, or the next direct
// message conversation, with unread messages. Adapted from
// zulip/zulip's web/src/topic_generator.ts and message_view.ts
// (Apache-2.0).

import type {ChannelSection} from "../left_sidebar/channel_sort.ts";
import {sort_channel_sections} from "../left_sidebar/channel_sort.ts";
import {narrow_place} from "../narrow_place.ts";
import type {Narrow} from "../narrow_url.ts";
import {pm_lookup_key_from_user_ids, user_ids_string_to_ids_array} from "../people.ts";
import type {AppState, Channel} from "../state/types.ts";
import {
    is_topic_followed,
    is_topic_muted,
    is_topic_unmuted_or_followed,
} from "../state/user_topics.ts";
import {topic_key} from "../topics.ts";
import {name_key} from "../util.ts";

export type NextTopic = {channel_id: number; topic: string};

type TopicState = Pick<
    AppState,
    | "channels"
    | "channel_folders"
    | "user_settings"
    | "topics"
    | "user_topics"
    | "unread_channel_messages"
>;

type NextTopicOptions = {
    only_followed_topics: boolean;
    // The ids of the sidebar's collapsed sections.
    collapsed_sections?: ReadonlySet<string>;
};

// The unread message ids of each topic, oldest first.
function unread_ids_by_topic(state: TopicState): Map<string, number[]> {
    const ids_by_topic = new Map<string, number[]>();
    for (const [message_id, {stream_id, topic}] of Object.entries(state.unread_channel_messages)) {
        const key = topic_key(stream_id, topic);
        const ids = ids_by_topic.get(key) ?? [];
        ids.push(Number(message_id));
        ids_by_topic.set(key, ids);
    }
    for (const ids of ids_by_topic.values()) {
        ids.sort((a, b) => a - b);
    }
    return ids_by_topic;
}

// Zulip's next_topic: the first topic with unread messages after the
// current one in the current channel, then before it, then in the
// channels after the current one, then from the first channel on.
// Channels of collapsed sections, which come last in channel_ids, are
// not among those after the current one.
export function next_topic(
    channel_ids: readonly number[],
    is_in_collapsed_section: (channel_id: number) => boolean,
    get_topics: (channel_id: number) => string[],
    has_unread_messages: (channel_id: number, topic: string) => boolean,
    current_channel_id: number | undefined,
    current_topic: string | undefined,
): NextTopic | undefined {
    const current_channel_index =
        current_channel_id === undefined ? -1 : channel_ids.indexOf(current_channel_id);

    if (current_channel_index >= 0) {
        const channel_id = channel_ids[current_channel_index]!;
        const topics = get_topics(channel_id);
        const current_key = current_topic?.toLowerCase();
        const current_topic_index =
            current_key === undefined
                ? -1
                : topics.findIndex((topic) => topic.toLowerCase() === current_key);
        const ordered = [
            ...topics.slice(current_topic_index + 1),
            ...topics.slice(0, Math.max(0, current_topic_index)),
        ];
        const topic = ordered.find((candidate) => has_unread_messages(channel_id, candidate));
        if (topic !== undefined) {
            return {channel_id, topic};
        }
    }

    // The current channel's topics were all checked above.
    const following = channel_ids.slice(current_channel_index + 1);
    const ordered_channel_ids = [
        ...following.filter((channel_id) => !is_in_collapsed_section(channel_id)),
        ...channel_ids.slice(0, Math.max(0, current_channel_index)),
        ...following.filter((channel_id) => is_in_collapsed_section(channel_id)),
    ];
    for (const channel_id of ordered_channel_ids) {
        const topic = get_topics(channel_id).find((candidate) =>
            has_unread_messages(channel_id, candidate),
        );
        if (topic !== undefined) {
            return {channel_id, topic};
        }
    }
    return undefined;
}

type TopicsToVisit = {
    visits_channel: (channel: Channel) => boolean;
    // Whether it goes to a topic of a channel that it visits.
    visits_topic: (channel_id: number, topic: string) => boolean;
    get_topics: (channel_id: number) => string[];
};

// The channels the n key goes through, and the topics it goes to in
// each.
function topics_to_visit(
    state: TopicState,
    narrow: Narrow | undefined,
    options: Pick<NextTopicOptions, "only_followed_topics">,
): TopicsToVisit {
    const {channel_id: current_channel_id} = narrow_place(narrow);
    const is_muted = (channel_id: number, topic: string): boolean =>
        is_topic_muted(state, channel_id, topic);
    const is_followed = (channel_id: number, topic: string): boolean =>
        is_topic_followed(state, channel_id, topic);
    const is_unmuted_or_followed = (channel_id: number, topic: string): boolean =>
        is_topic_unmuted_or_followed(state, channel_id, topic);
    const recent_topics = (channel_id: number): string[] =>
        (state.topics[channel_id] ?? []).map((summary) => summary.topic);

    function visits_topic(channel_id: number, topic: string): boolean {
        if (options.only_followed_topics) {
            return is_followed(channel_id, topic);
        }
        // n inside a muted topic goes on to the topics of its channel
        // that are not muted, so that n works in muted channels.
        if (
            narrow?.kind === "topic" &&
            narrow.channel_id === channel_id &&
            !is_unmuted_or_followed(channel_id, narrow.topic)
        ) {
            return !is_muted(channel_id, topic);
        }
        return state.channels[channel_id]?.is_muted === true
            ? is_unmuted_or_followed(channel_id, topic)
            : !is_muted(channel_id, topic);
    }

    return {
        visits_topic,
        // Leaving out muted channels, unless the user is in one or it
        // has a topic they unmuted.
        visits_channel(channel) {
            if (!channel.is_muted) {
                return true;
            }
            const topics = recent_topics(channel.stream_id);
            if (options.only_followed_topics) {
                return topics.some((topic) => is_followed(channel.stream_id, topic));
            }
            return (
                channel.stream_id === current_channel_id ||
                topics.some((topic) => is_unmuted_or_followed(channel.stream_id, topic))
            );
        },
        get_topics(channel_id) {
            return recent_topics(channel_id).filter((topic) => visits_topic(channel_id, topic));
        },
    };
}

// The user's channels in the sidebar's order, but with those of
// collapsed sections last.
function channels_in_order(
    state: TopicState,
    collapsed_sections: ReadonlySet<string> | undefined,
): {channels: Channel[]; collapsed_channel_ids: ReadonlySet<number>} {
    const is_collapsed = (section: ChannelSection): boolean =>
        collapsed_sections?.has(section.id) === true;
    const channels_of = (section: ChannelSection): Channel[] => [
        ...section.channels,
        ...section.muted_channels,
        ...section.inactive_channels,
    ];
    const sections = sort_channel_sections(state);
    const collapsed_channels = sections
        .filter((section) => is_collapsed(section))
        .flatMap((section) => channels_of(section));
    return {
        channels: [
            ...sections
                .filter((section) => !is_collapsed(section))
                .flatMap((section) => channels_of(section)),
            ...collapsed_channels,
        ],
        collapsed_channel_ids: new Set(collapsed_channels.map((channel) => channel.stream_id)),
    };
}

// For the n key, and Shift+N, which goes only to followed topics.
// Topics the user left unread in the current topic narrow are skipped
// once: kept_unread holds the first unread message of each, and is
// updated.
export function get_next_topic(
    state: TopicState,
    narrow: Narrow | undefined,
    kept_unread: Set<number>,
    options: NextTopicOptions,
): NextTopic | undefined {
    const {channel_id: current_channel_id, topic: current_topic} = narrow_place(narrow);
    const unread_ids = unread_ids_by_topic(state);
    const {visits_channel, get_topics} = topics_to_visit(state, narrow, options);
    const {channels, collapsed_channel_ids} = channels_in_order(state, options.collapsed_sections);

    if (narrow?.kind === "topic") {
        const first_unread = unread_ids.get(topic_key(narrow.channel_id, narrow.topic))?.[0];
        if (first_unread !== undefined) {
            kept_unread.add(first_unread);
        }
    }

    function has_unread_messages(channel_id: number, topic: string): boolean {
        const ids = unread_ids.get(topic_key(channel_id, topic)) ?? [];
        if (ids.length === 0) {
            return false;
        }
        // A topic the user left unread is skipped once, to come back
        // to later.
        if (ids.some((id) => kept_unread.has(id))) {
            for (const id of ids) {
                kept_unread.delete(id);
            }
            return false;
        }
        return true;
    }

    return next_topic(
        channels.filter((channel) => visits_channel(channel)).map((channel) => channel.stream_id),
        (channel_id) => collapsed_channel_ids.has(channel_id),
        get_topics,
        has_unread_messages,
        current_channel_id,
        current_topic,
    );
}

// Zulip's has_next_unread_topic: whether the n key has a topic to go
// to, including those the user left unread, which it skips once.
export function has_next_unread_topic(
    state: TopicState & Pick<AppState, "unread_topic_counts">,
    narrow: Narrow | undefined,
): boolean {
    const {channel_id: current_channel_id, topic: current_topic} = narrow_place(narrow);
    const current_key = current_topic === undefined ? undefined : name_key(current_topic);
    const {visits_topic} = topics_to_visit(state, narrow, {
        only_followed_topics: false,
    });
    // Few channels have unread messages, and few of their topics, so
    // the others are not read.
    return Object.entries(state.unread_topic_counts).some(([id, counts]) => {
        const channel = state.channels[Number(id)];
        if (channel === undefined) {
            return false;
        }
        const {stream_id: channel_id} = channel;
        const unread_keys = new Set(
            Object.keys(counts).filter(
                (key) =>
                    (channel_id !== current_channel_id || key !== current_key) &&
                    visits_topic(channel_id, key),
            ),
        );
        // A channel can have thousands of topics. The newest come first,
        // and are the most likely to have unread messages.
        return (
            unread_keys.size > 0 &&
            state.topics[channel_id]?.some(({topic}) => unread_keys.has(name_key(topic))) === true
        );
    });
}

type DirectMessageState = Pick<
    AppState,
    "current_user_id" | "recent_dm_conversations" | "unread_direct_message_counts"
>;

// Zulip's get_next_unread_pm_string, for the p key: the next recent
// conversation with unread messages after the current one, newest
// first, as the participants other than the current user.
export function next_unread_direct_message(
    state: DirectMessageState,
    narrow: Narrow | undefined,
): number[] | undefined {
    const keys = Object.entries(state.recent_dm_conversations)
        .toSorted(([, a], [, b]) => b - a)
        .map(([key]) => key);
    const {user_ids} = narrow_place(narrow);
    const current_index =
        user_ids === undefined
            ? -1
            : keys.indexOf(pm_lookup_key_from_user_ids(user_ids, state.current_user_id));
    const ordered = [
        ...keys.slice(current_index + 1),
        ...keys.slice(0, Math.max(0, current_index)),
    ];
    const next = ordered.find((key) => (state.unread_direct_message_counts[key] ?? 0) > 0);
    return next === undefined ? undefined : user_ids_string_to_ids_array(next);
}
