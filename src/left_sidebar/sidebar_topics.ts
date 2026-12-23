// The topics that the left sidebar lists under its channels.

import type {Accessor} from "solid-js";
import {createMemo} from "solid-js";

import {listed_visibility_policy} from "../popovers/kept_topic_visibility.ts";
import {use_app} from "../state/app_context.ts";
import {topics_with_local_echoes} from "../state/local_echoes.ts";
import type {Channel} from "../state/types.ts";
import {topics_with_unread_mentions} from "../state/unread_mention_topics.ts";
import {get_visibility_policy} from "../state/user_topics.ts";
import {get_final_topic_display_name} from "../topics.ts";
import {name_key} from "../util.ts";

import type {ChannelZoom} from "./channel_zoom.ts";
import type {TopicList as TopicListData} from "./topic_list_data.ts";
import {get_topic_list, topic_matches_search_term} from "./topic_list_data.ts";

export type SidebarTopics = {
    // Those of the channel that the sidebar is zoomed in to, or else
    // of the current one.
    topic_list: Accessor<TopicListData | undefined>;
    channel_topic_list: (channel: Channel) => TopicListData | undefined;
    has_matching_topic: (channel: Channel) => boolean;
};

export function create_sidebar_topics(options: {
    // The channel and topic that the app shows.
    current_channel_id: () => number | undefined;
    current_topic: () => string | undefined;
    zoom: ChannelZoom;
    search_term: () => string;
    // Defined while the search is for topics only.
    topic_search_term: () => string | undefined;
    name_matches_search: (name: string) => boolean;
}): SidebarTopics {
    const {state} = use_app();
    const is_topic_muted = (channel_id: number, topic: string): boolean =>
        get_visibility_policy(state, channel_id, topic) === "muted";
    // What the sidebar's filter looks for in a channel's topics. As in
    // Zulip, a channel found by its name shows all its topics.
    const sidebar_topic_term = (channel: Channel): string =>
        options.topic_search_term() ??
        (options.name_matches_search(channel.name) ? "" : options.search_term());
    function channel_topic_list(channel: Channel): TopicListData | undefined {
        const zoomed = options.zoom.channel();
        // Copied, since most topics have none: looking each topic up
        // in the store would track every topic of the channel.
        const unread_counts = {...state.unread_topic_counts[channel.stream_id]};
        const list = get_topic_list(topics_with_local_echoes(state, channel.stream_id), {
            active_topic:
                channel.stream_id === options.current_channel_id()
                    ? options.current_topic()
                    : undefined,
            // Read from the store, not from shared_unread_counts, so that
            // the list follows its own channel's unread messages, not
            // every channel's.
            unread_count: (topic) => unread_counts[name_key(topic)] ?? 0,
            visibility_policy: (topic) => listed_visibility_policy(state, channel.stream_id, topic),
            channel_is_muted: channel.is_muted,
            topics_with_unread_mentions: topics_with_unread_mentions(state, channel.stream_id),
            zoomed: zoomed !== undefined,
            search_term:
                zoomed === undefined
                    ? sidebar_topic_term(channel)
                    : options.zoom.search_text().trim(),
            topic_state_filter: zoomed === undefined ? undefined : options.zoom.state_filter(),
            empty_topic_display_name: get_final_topic_display_name("", state.realm),
        });
        return list.items.length > 0 || list.has_more ? list : undefined;
    }
    const topic_list = createMemo((): TopicListData | undefined => {
        const channel_id = options.zoom.channel()?.stream_id ?? options.current_channel_id();
        const channel = channel_id === undefined ? undefined : state.channels[channel_id];
        return channel === undefined ? undefined : channel_topic_list(channel);
    });
    // As Zulip, the filter also finds the current channel by its
    // topics, and a topic search finds any channel. A muted topic, or
    // one without messages, counts only while it is the current one.
    const has_matching_topic = (channel: Channel): boolean => {
        const matches = (topic: string): boolean =>
            topic_matches_search_term(
                topic,
                options.topic_search_term() ?? options.search_term(),
                get_final_topic_display_name("", state.realm),
            );
        const topic = options.current_topic();
        if (channel.stream_id === options.current_channel_id()) {
            if (topic !== undefined && matches(topic)) {
                return true;
            }
        } else if (options.topic_search_term() === undefined) {
            return false;
        }
        return topics_with_local_echoes(state, channel.stream_id).some(
            (summary) =>
                !is_topic_muted(channel.stream_id, summary.topic) && matches(summary.topic),
        );
    };
    return {topic_list, channel_topic_list, has_matching_topic};
}
