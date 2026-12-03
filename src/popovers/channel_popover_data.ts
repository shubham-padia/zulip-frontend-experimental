// What the channel menu offers, as zulip/zulip's
// stream_popover.build_stream_popover and
// left_sidebar_stream_actions_popover.hbs (Apache-2.0), with the
// items this client supports.

import {channel_settings_hash as channel_tab_hash} from "../channels/channels_route.ts";
import {is_empty_topic_only_channel} from "../compose/compose_validate.ts";
import type {AppState, Channel} from "../state/types.ts";
import {is_user_in_setting_group} from "../state/user_groups.ts";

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
    "realm" | "users" | "user_groups" | "current_user_id" | "unread_topic_counts" | "user_settings"
>;

const administrator_role = 200;

// As stream_data.can_administer_channel.
function can_administer_channel(state: ChannelPopoverState, channel: Channel): boolean {
    const user = state.users[state.current_user_id];
    if (user === undefined) {
        return false;
    }
    if (user.role <= administrator_role) {
        return true;
    }
    return (
        !user.is_guest &&
        is_user_in_setting_group(channel.can_administer_channel_group, user.user_id, state)
    );
}

// As hash_util.channels_settings_edit_url. A subscriber has metadata
// access, so channel administrators get the "general" section, and
// others their personal settings.
export function channel_settings_hash(state: ChannelPopoverState, channel: Channel): string {
    const section = can_administer_channel(state, channel) ? "general" : "personal";
    return channel_tab_hash(channel, section);
}

// Where the menu opened from. As in the web app, the menu of an
// Inbox channel header offers both of the channel's views, since
// that header leads to neither of them.
export type ChannelPopoverContext = "left_sidebar" | "inbox";

export function channel_popover_data(
    state: ChannelPopoverState,
    channel: Channel,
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
    const from_inbox = context === "inbox";
    return {
        has_unread_messages: unread_count > 0,
        show_go_to_channel_feed: (from_inbox || default_view !== "channel_feed") && has_topics,
        show_go_to_list_of_topics: (from_inbox || default_view !== "list_of_topics") && has_topics,
    };
}
