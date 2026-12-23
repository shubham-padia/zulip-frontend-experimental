// What the channel menu offers, as zulip/zulip's
// stream_popover.build_stream_popover and
// left_sidebar_stream_actions_popover.hbs (Apache-2.0), with the
// items this client supports.

import {channels_settings_edit_url} from "../channels/channels_route.ts";
import {is_subscribed} from "../state/channel_info.ts";
import {can_administer_channel} from "../state/permissions.ts";
import {is_empty_topic_only_channel} from "../state/topics_policy.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";

export type ChannelPopoverData = {
    has_unread_messages: boolean;
    // Whether clicking the channel opens something other than its
    // feed, so that the menu offers going there.
    show_go_to_channel_feed: boolean;
    // Likewise, whether the menu offers the channel's list of topics.
    show_go_to_list_of_topics: boolean;
};

type ChannelPopoverState = Pick<
    AppState,
    | "archived_channels"
    | "channels"
    | "current_user_id"
    | "realm"
    | "unread_topic_counts"
    | "user_groups"
    | "user_settings"
    | "users"
>;

// Where the menu's "Channel settings" leads, as in the web app.
// Subscribers who may not administer the channel get their personal
// settings for it, which others don't have.
export function channel_popover_settings_url(
    state: ChannelPopoverState,
    channel: ChannelInfo,
): string {
    const section =
        can_administer_channel(state, channel) || !is_subscribed(state, channel.stream_id)
            ? "general"
            : "personal";
    return channels_settings_edit_url(channel, section);
}

// Where the menu opened from. As in the web app, the menus of an
// Inbox channel header and of the navbar's title offer both of the
// channel's views, since neither leads to one of them.
export type ChannelPopoverContext = "left_sidebar" | "inbox" | "navbar";

export function channel_popover_data(
    state: ChannelPopoverState,
    channel: ChannelInfo,
    context: ChannelPopoverContext = "left_sidebar",
): ChannelPopoverData {
    // Muted topics count too, as the web app's unmuted_count plus
    // muted_count.
    const unread_count = Object.values(state.unread_topic_counts[channel.stream_id] ?? {}).reduce(
        (sum, count) => sum + count,
        0,
    );
    const default_view = state.user_settings.web_channel_default_view;
    const has_topics = !is_empty_topic_only_channel(channel, state.realm);
    const offer_default_view = context !== "left_sidebar";
    return {
        has_unread_messages: unread_count > 0,
        show_go_to_channel_feed:
            (offer_default_view || default_view !== "channel_feed") && has_topics,
        show_go_to_list_of_topics:
            (offer_default_view || default_view !== "list_of_topics") && has_topics,
    };
}
