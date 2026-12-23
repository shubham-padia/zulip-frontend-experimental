// Who may subscribe to and create channels, as zulip/zulip's
// web/src/stream_data.ts and settings_data.ts (Apache-2.0) decide.
// See https://zulip.com/help/channel-permissions.

import {group_setting_value_schema} from "../api/register.ts";
import {read_setting} from "../settings/settings_data.ts";
import {
    can_administer_channel,
    is_current_user_guest,
    is_organization_admin,
    user_has_permission_for_group_setting,
} from "../state/permissions.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";
import {is_setting_group_set_to_nobody_group} from "../state/user_groups.ts";

type PermissionState = Pick<
    AppState,
    "realm" | "current_user_id" | "users" | "user_groups" | "channels"
>;

// Whether the channel lets the user subscribe, or subscribe others,
// as stream_data.has_content_access_via_group_permissions.
export function has_content_access_via_group_permissions(
    state: PermissionState,
    channel: ChannelInfo,
): boolean {
    return (
        user_has_permission_for_group_setting(
            channel.can_subscribe_group,
            "can_subscribe_group",
            "stream",
            state,
        ) ||
        user_has_permission_for_group_setting(
            channel.can_add_subscribers_group,
            "can_add_subscribers_group",
            "stream",
            state,
        )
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
    if (is_current_user_guest(state)) {
        return false;
    }
    return !channel.invite_only || has_content_access_via_group_permissions(state, channel);
}

// Whether the user may subscribe to the channel, or unsubscribe from
// it, which a subscriber always may.
export function can_toggle_subscription(state: PermissionState, channel: ChannelInfo): boolean {
    return state.channels[channel.stream_id] !== undefined || has_content_access(state, channel);
}

// Whether the user could not subscribe again after unsubscribing, as
// the web app's sub_or_unsub decides to ask first.
export function would_lose_access(state: PermissionState, channel: ChannelInfo): boolean {
    return (
        is_current_user_guest(state) ||
        (channel.invite_only && !has_content_access_via_group_permissions(state, channel))
    );
}

// Whether unsubscribing the channel's last subscriber would leave
// nobody who can read it or subscribe to it.
export function organization_would_lose_access(
    state: Pick<PermissionState, "user_groups">,
    channel: ChannelInfo,
): boolean {
    return (
        channel.invite_only &&
        channel.subscriber_count === 1 &&
        is_setting_group_set_to_nobody_group(channel.can_subscribe_group, state) &&
        is_setting_group_set_to_nobody_group(channel.can_add_subscribers_group, state)
    );
}

// Whether the user may subscribe other users to the channel, as
// stream_data.can_subscribe_others: a subscriber or anyone who may
// read it, with the organization's permission, the channel's own, or
// as one of its administrators.
export function can_subscribe_others(state: PermissionState, channel: ChannelInfo): boolean {
    if (state.channels[channel.stream_id] === undefined && !has_content_access(state, channel)) {
        return false;
    }
    return (
        is_organization_admin(state) ||
        user_has_permission_for_group_setting(
            state.realm.realm_can_add_subscribers_group,
            "can_add_subscribers_group",
            "realm",
            state,
        ) ||
        user_has_permission_for_group_setting(
            channel.can_administer_channel_group,
            "can_administer_channel_group",
            "stream",
            state,
        ) ||
        user_has_permission_for_group_setting(
            channel.can_add_subscribers_group,
            "can_add_subscribers_group",
            "stream",
            state,
        )
    );
}

export type ChannelPrivacy = "public" | "private" | "web_public";

// The kinds of channel the user may create.
export function creatable_channel_privacies(state: PermissionState): ChannelPrivacy[] {
    const realm = state.realm;
    const privacies: ChannelPrivacy[] = [];
    if (
        user_has_permission_for_group_setting(
            realm.realm_can_create_public_channel_group,
            "can_create_public_channel_group",
            "realm",
            state,
        )
    ) {
        privacies.push("public");
    }
    if (
        user_has_permission_for_group_setting(
            realm.realm_can_create_private_channel_group,
            "can_create_private_channel_group",
            "realm",
            state,
        )
    ) {
        privacies.push("private");
    }
    if (
        realm.server_web_public_streams_enabled &&
        realm.realm_enable_spectator_access &&
        user_has_permission_for_group_setting(
            realm.realm_can_create_web_public_channel_group,
            "can_create_web_public_channel_group",
            "realm",
            state,
        )
    ) {
        privacies.push("web_public");
    }
    return privacies;
}

export function can_create_channels(state: PermissionState): boolean {
    return creatable_channel_privacies(state).length > 0;
}

// What the user may see and change in a channel's settings, as the
// web app's stream_data.ts and stream_settings_data.ts decide.

type SettingsPermissionState = PermissionState & Pick<AppState, "settings_data">;

function is_subscribed(state: PermissionState, channel: ChannelInfo): boolean {
    return state.channels[channel.stream_id] !== undefined || "color" in channel;
}

// Whether the user may see the channel's name, description and
// subscribers.
export function has_metadata_access(state: SettingsPermissionState, channel: ChannelInfo): boolean {
    if (channel.is_web_public) {
        return true;
    }
    if (!is_current_user_guest(state) && !channel.invite_only) {
        return true;
    }
    return (
        is_subscribed(state, channel) ||
        can_administer_channel(state, channel) ||
        user_has_permission_for_group_setting(
            channel.can_add_subscribers_group,
            "can_add_subscribers_group",
            "stream",
            state,
        ) ||
        user_has_permission_for_group_setting(
            channel.can_subscribe_group,
            "can_subscribe_group",
            "stream",
            state,
        )
    );
}

// Whether the user may read the channel's messages.
export function has_settings_content_access(
    state: SettingsPermissionState,
    channel: ChannelInfo,
): boolean {
    return is_subscribed(state, channel) || has_content_access(state, channel);
}

// Settings that grant access to the channel's messages, such as its
// privacy or who may subscribe, need content access to change.
export function can_change_permissions_requiring_content_access(
    state: SettingsPermissionState,
    channel: ChannelInfo,
): boolean {
    return has_settings_content_access(state, channel) && can_administer_channel(state, channel);
}

// The others, such as its name, description and folder, need
// metadata access.
export function can_change_permissions_requiring_metadata_access(
    state: SettingsPermissionState,
    channel: ChannelInfo,
): boolean {
    return has_metadata_access(state, channel) && can_administer_channel(state, channel);
}

export function can_archive_channel(state: SettingsPermissionState, channel: ChannelInfo): boolean {
    return !channel.is_archived && can_administer_channel(state, channel);
}

// Whether "View channel" can show the channel's messages.
export function can_preview_channel(state: SettingsPermissionState, channel: ChannelInfo): boolean {
    return channel.history_public_to_subscribers && has_settings_content_access(state, channel);
}

export function can_unsubscribe_others(
    state: SettingsPermissionState,
    channel: ChannelInfo,
): boolean {
    if (!has_metadata_access(state, channel)) {
        return false;
    }
    return (
        can_administer_channel(state, channel) ||
        user_has_permission_for_group_setting(
            channel.can_remove_subscribers_group,
            "can_remove_subscribers_group",
            "stream",
            state,
        )
    );
}

// Who may change the realm-limited channel settings: the message
// deletion and topics policies need the realm's permission as well
// as the channel's. A new channel, undefined here, needs only the
// realm's.
export function can_set_realm_limited_setting(
    state: SettingsPermissionState,
    channel: ChannelInfo | undefined,
    realm_setting:
        "realm_can_set_delete_message_policy_group" | "realm_can_set_topics_policy_group",
): boolean {
    if (is_organization_admin(state)) {
        return true;
    }
    const realm_group = read_setting(
        state.settings_data,
        realm_setting,
        group_setting_value_schema,
    );
    return (
        realm_group !== undefined &&
        user_has_permission_for_group_setting(
            realm_group,
            realm_setting.replace(/^realm_/, ""),
            "realm",
            state,
        ) &&
        (channel === undefined || can_administer_channel(state, channel))
    );
}
