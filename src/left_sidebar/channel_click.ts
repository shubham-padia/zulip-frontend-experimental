// Where a click on a channel in the left sidebar leads, as the user's
// web_channel_default_view setting says. Adapted from zulip/zulip's
// web/src/stream_list.ts on_sidebar_channel_click (Apache-2.0).

import type {Narrow} from "../narrow_url.ts";

// The setting's values, as zulip/zulip's settings_config.ts
// web_channel_default_view_values.
export const web_channel_default_view_values = {
    top_topic_in_channel: 1,
    channel_feed: 2,
    list_of_topics: 3,
    top_unread_topic_in_channel: 4,
} as const;

export type ChannelClickOptions = {
    channel_id: number;
    // The user's web_channel_default_view, if the server sent one.
    default_view: number | undefined;
    current_narrow: Narrow | undefined;
    // Whether messages in the channel can only go to the empty topic.
    is_empty_topic_only: boolean;
    // The channel's topics as its left sidebar topic list shows them,
    // without muted topics, with their unread counts. Undefined while
    // the channel has no known topics, so the caller fetches them
    // first.
    topics: {topic: string; unread_count: number}[] | undefined;
};

// The narrow to open, or "fetch_topics" when the channel's topics
// must be fetched first.
export function channel_click_narrow(options: ChannelClickOptions): Narrow | "fetch_topics" {
    const {channel_id, current_narrow} = options;
    const channel_feed: Narrow = {kind: "channel", channel_id};
    // A channel that does not support topics opens its only topic,
    // whatever the setting.
    if (options.is_empty_topic_only) {
        return {kind: "topic", channel_id, topic: ""};
    }
    // This client has no list of topics view (the web app's
    // #topics/channel/ hash), so that setting opens the channel feed,
    // which is where the web app's list of topics links lead.
    if (options.default_view === web_channel_default_view_values.list_of_topics) {
        return channel_feed;
    }
    // From a topic of the channel, a click leads to the channel feed.
    if (current_narrow?.kind === "topic" && current_narrow.channel_id === channel_id) {
        return channel_feed;
    }
    if (options.default_view === web_channel_default_view_values.channel_feed) {
        return channel_feed;
    }
    if (options.topics === undefined) {
        return "fetch_topics";
    }
    // The top topic also stands in for the top unread topic when the
    // channel has no unread topics that are not muted.
    let target = options.topics[0];
    if (options.default_view === web_channel_default_view_values.top_unread_topic_in_channel) {
        target = options.topics.find((item) => item.unread_count > 0) ?? target;
    }
    return target === undefined ? channel_feed : {kind: "topic", channel_id, topic: target.topic};
}
