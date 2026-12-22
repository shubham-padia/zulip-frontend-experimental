// Who may subscribe to and create channels, as zulip/zulip's
// web/src/stream_data.ts and settings_data.ts (Apache-2.0) decide.
// See https://zulip.com/help/channel-permissions.

import * as z from "zod/mini";

import {group_setting_value_schema} from "../api/register.ts";
import {read_setting} from "../settings/settings_data.ts";
import type {AppState, ChannelInfo, GroupSettingValue} from "../state/types.ts";
import {is_user_in_setting_group} from "../state/user_groups.ts";
import {ROLE_ADMINISTRATOR} from "../user_roles.ts";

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

// Whether the channel lets the user subscribe, or subscribe others,
// as stream_data.has_content_access_via_group_permissions.
export function has_content_access_via_group_permissions(
    state: PermissionState,
    channel: ChannelInfo,
): boolean {
    return (
        has_group_permission(state, channel.can_subscribe_group) ||
        has_group_permission(state, channel.can_add_subscribers_group)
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
    if (has_content_access_via_group_permissions(state, channel)) {
        return true;
    }
    return !channel.invite_only;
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
        is_guest(state) ||
        (channel.invite_only && !has_content_access_via_group_permissions(state, channel))
    );
}

// Whether unsubscribing the channel's last subscriber would leave
// nobody who can read it or subscribe to it.
export function organization_would_lose_access(
    state: Pick<PermissionState, "user_groups">,
    channel: ChannelInfo,
): boolean {
    const is_nobody = (value: GroupSettingValue): boolean =>
        typeof value === "number"
            ? state.user_groups[value]?.name === "role:nobody"
            : value.direct_members.length === 0 && value.direct_subgroups.length === 0;
    return (
        channel.invite_only &&
        channel.subscriber_count === 1 &&
        is_nobody(channel.can_subscribe_group) &&
        is_nobody(channel.can_add_subscribers_group)
    );
}

// Whether the user may subscribe other users to the channel, as when
// inviting them: a subscriber or anyone who may read it, with the
// organization's permission, the channel's own, or as one of its
// administrators.
export function can_invite_subscribers(state: PermissionState, channel: ChannelInfo): boolean {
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

// What the user may see and change in a channel's settings, as the
// web app's stream_data.ts and stream_settings_data.ts decide.

type SettingsPermissionState = PermissionState & Pick<AppState, "settings_data">;

function is_admin(state: PermissionState): boolean {
    const role = state.users[state.current_user_id]?.role;
    return role !== undefined && role <= ROLE_ADMINISTRATOR;
}

function is_subscribed(state: PermissionState, channel: ChannelInfo): boolean {
    return state.channels[channel.stream_id] !== undefined || "color" in channel;
}

const permission_config_schema = z.object({allow_everyone_group: z.boolean()});

// Whether the user is in a channel or realm group setting, which
// lets guests in only where the server's configuration of the
// setting allows everyone's group.
function in_group_setting(
    state: SettingsPermissionState,
    setting_value: GroupSettingValue,
    setting_name: string,
    setting_type: "stream" | "realm",
): boolean {
    const configs = read_setting(
        state.settings_data,
        "server_supported_permission_settings",
        z.record(z.string(), z.record(z.string(), permission_config_schema)),
    );
    const allow_everyone_group =
        configs?.[setting_type]?.[setting_name]?.allow_everyone_group ?? false;
    if (!allow_everyone_group && is_guest(state)) {
        return false;
    }
    return is_user_in_setting_group(setting_value, state.current_user_id, state);
}

// Whether the user may see the channel's name, description and
// subscribers.
export function has_metadata_access(state: SettingsPermissionState, channel: ChannelInfo): boolean {
    if (channel.is_web_public) {
        return true;
    }
    if (!is_guest(state) && !channel.invite_only) {
        return true;
    }
    return (
        is_subscribed(state, channel) ||
        can_administer_channel(state, channel) ||
        has_group_permission(state, channel.can_add_subscribers_group) ||
        has_group_permission(state, channel.can_subscribe_group)
    );
}

// Whether the user may read the channel's messages.
export function has_settings_content_access(
    state: SettingsPermissionState,
    channel: ChannelInfo,
): boolean {
    return is_subscribed(state, channel) || has_content_access(state, channel);
}

export function can_administer_channel(
    state: SettingsPermissionState,
    channel: ChannelInfo,
): boolean {
    return (
        is_admin(state) ||
        in_group_setting(
            state,
            channel.can_administer_channel_group,
            "can_administer_channel_group",
            "stream",
        )
    );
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

export function can_subscribe_others(
    state: SettingsPermissionState,
    channel: ChannelInfo,
): boolean {
    if (!has_settings_content_access(state, channel)) {
        return false;
    }
    const realm_group = read_setting(
        state.settings_data,
        "realm_can_add_subscribers_group",
        group_setting_value_schema,
    );
    return (
        (realm_group !== undefined &&
            in_group_setting(state, realm_group, "can_add_subscribers_group", "realm")) ||
        can_administer_channel(state, channel) ||
        in_group_setting(
            state,
            channel.can_add_subscribers_group,
            "can_add_subscribers_group",
            "stream",
        )
    );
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
        in_group_setting(
            state,
            channel.can_remove_subscribers_group,
            "can_remove_subscribers_group",
            "stream",
        )
    );
}

// Who may change the realm-limited channel settings: the message
// deletion and topics policies need the realm's permission as well
// as the channel's.
export function can_set_realm_limited_setting(
    state: SettingsPermissionState,
    channel: ChannelInfo,
    realm_setting:
        "realm_can_set_delete_message_policy_group" | "realm_can_set_topics_policy_group",
): boolean {
    if (is_admin(state)) {
        return true;
    }
    const realm_group = read_setting(
        state.settings_data,
        realm_setting,
        group_setting_value_schema,
    );
    return (
        realm_group !== undefined &&
        in_group_setting(state, realm_group, realm_setting.replace(/^realm_/, ""), "realm") &&
        can_administer_channel(state, channel)
    );
}
