// Who may subscribe to and create channels, as zulip/zulip's
// web/src/stream_data.ts and settings_data.ts (Apache-2.0) decide.
// See https://zulip.com/help/channel-permissions.

import type {AppState, ChannelInfo, GroupSettingValue} from "../state/types.ts";
import {is_user_in_setting_group} from "../state/user_groups.ts";

type PermissionState = Pick<
    AppState,
    "realm" | "current_user_id" | "users" | "user_groups" | "channels"
>;

function is_guest(state: PermissionState): boolean {
    return state.users[state.current_user_id]?.is_guest === true;
}

// For the group settings of channels and channel creation, which
// never let guests in, even through role:everyone.
function has_group_permission(state: PermissionState, setting_value: GroupSettingValue): boolean {
    return (
        !is_guest(state) && is_user_in_setting_group(setting_value, state.current_user_id, state)
    );
}

// Whether the user may read a channel's messages without being
// subscribed, and so subscribe to it: any web-public channel, other
// public channels unless they are a guest, and private channels
// that let them subscribe.
export function has_content_access(state: PermissionState, channel: ChannelInfo): boolean {
    if (channel.is_web_public) {
        return true;
    }
    if (is_guest(state)) {
        return false;
    }
    if (
        has_group_permission(state, channel.can_subscribe_group) ||
        has_group_permission(state, channel.can_add_subscribers_group)
    ) {
        return true;
    }
    return !channel.invite_only;
}

// Whether the user may subscribe to the channel, or unsubscribe from
// it, which a subscriber always may.
export function can_toggle_subscription(state: PermissionState, channel: ChannelInfo): boolean {
    return state.channels[channel.stream_id] !== undefined || has_content_access(state, channel);
}

// Whether the user may subscribe other users to the channel, as when
// inviting them: a subscriber or anyone who may read it, with the
// organization's permission, the channel's own, or as one of its
// administrators.
export function can_subscribe_others(state: PermissionState, channel: ChannelInfo): boolean {
    if (state.channels[channel.stream_id] === undefined && !has_content_access(state, channel)) {
        return false;
    }
    const is_admin = (state.users[state.current_user_id]?.role ?? 400) <= 200;
    return (
        is_admin ||
        has_group_permission(state, state.realm.realm_can_add_subscribers_group) ||
        has_group_permission(state, channel.can_administer_channel_group) ||
        has_group_permission(state, channel.can_add_subscribers_group)
    );
}

export type ChannelPrivacy = "public" | "private" | "web_public";

// The kinds of channel the user may create.
export function creatable_channel_privacies(state: PermissionState): ChannelPrivacy[] {
    const realm = state.realm;
    const privacies: ChannelPrivacy[] = [];
    if (has_group_permission(state, realm.realm_can_create_public_channel_group)) {
        privacies.push("public");
    }
    if (has_group_permission(state, realm.realm_can_create_private_channel_group)) {
        privacies.push("private");
    }
    if (
        realm.server_web_public_streams_enabled &&
        realm.realm_enable_spectator_access &&
        has_group_permission(state, realm.realm_can_create_web_public_channel_group)
    ) {
        privacies.push("web_public");
    }
    return privacies;
}

export function can_create_channels(state: PermissionState): boolean {
    return creatable_channel_privacies(state).length > 0;
}
