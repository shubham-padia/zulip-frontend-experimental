// What the end of a channel's feed says about the user's
// subscription, as zulip/zulip's message_list.ts
// update_trailing_bookend (Apache-2.0) decides.

import {can_toggle_subscription} from "../channels/channel_permissions.ts";
import {get_channel_info} from "../state/channel_info.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";

export type TrailingBookend =
    // A channel the user can no longer see, as after it was archived.
    | {kind: "archived"}
    // The user subscribed since the last message.
    | {kind: "subscribed"; channel: ChannelInfo}
    // The user does not receive the channel's events, so the feed
    // does not update.
    | {kind: "not_subscribed"; channel: ChannelInfo};

export function trailing_bookend(
    state: Pick<
        AppState,
        | "channels"
        | "unsubscribed_channels"
        | "archived_channels"
        | "realm"
        | "current_user_id"
        | "users"
        | "user_groups"
    >,
    channel_id: number,
    // Whether that changed since the feed's last message.
    subscription_changed: boolean,
): TrailingBookend | undefined {
    const channel = get_channel_info(state, channel_id);
    if (channel === undefined) {
        return {kind: "archived"};
    }
    // A user who could not subscribe has nothing to do here.
    if (!can_toggle_subscription(state, channel)) {
        return undefined;
    }
    if (state.channels[channel_id] !== undefined) {
        return subscription_changed ? {kind: "subscribed", channel} : undefined;
    }
    return {kind: "not_subscribed", channel};
}
