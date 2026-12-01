// Who may edit, move, delete and mark unread a message, as zulip/zulip's
// web/src/message_edit.ts, message_delete.ts, stream_data.ts,
// settings_data.ts and popover_menus_data.ts (Apache-2.0). The server
// checks these too; the client only offers what the server would
// allow.

import {is_empty_topic_only_channel} from "../compose/compose_validate.ts";

import type {AppState, Channel, GroupSettingValue, Message} from "./types.ts";
import {is_user_in_setting_group} from "./user_groups.ts";

export type PermissionState = Pick<
    AppState,
    "realm" | "channels" | "users" | "user_groups" | "current_user_id"
>;

// The role value of moderators in the API. Owners (100) and
// administrators (200) count as moderators too.
const moderator_role = 300;
const administrator_role = 200;

// As the web app's current_user.is_moderator, which is true for
// owners and administrators too: they may move messages after the
// time limits.
function is_moderator(state: PermissionState): boolean {
    const role = state.users[state.current_user_id]?.role;
    return role !== undefined && role <= moderator_role;
}

// As settings_data.user_has_permission_for_group_setting. Settings
// that do not allow the everyone group never include guests.
function has_permission(
    state: PermissionState,
    setting_value: GroupSettingValue,
    allow_everyone_group: boolean,
): boolean {
    if (!allow_everyone_group && state.users[state.current_user_id]?.is_guest === true) {
        return false;
    }
    return is_user_in_setting_group(setting_value, state.current_user_id, state);
}

// Whether a limit, in seconds after the message was sent, has not
// passed yet. A null limit never passes.
function within_limit(message: Message, limit_seconds: number | null): boolean {
    return limit_seconds === null || limit_seconds + (message.timestamp - Date.now() / 1000) > 0;
}

// As message_edit.is_message_editable_ignoring_permissions: messages
// the server has not confirmed cannot be changed.
function is_editable_ignoring_permissions(message: Message): boolean {
    return !message.is_local_echo && message.failed_request !== true;
}

function sent_by_me(state: PermissionState, message: Message): boolean {
    return message.sender_id === state.current_user_id;
}

// As stream_data.can_administer_channel: organization
// administrators administer every channel.
function can_administer_channel(state: PermissionState, channel: Channel): boolean {
    const role = state.users[state.current_user_id]?.role;
    if (role !== undefined && role <= administrator_role) {
        return true;
    }
    return has_permission(state, channel.can_administer_channel_group, false);
}

// As stream_data.user_can_move_messages_within_channel.
function can_move_messages_within_channel(state: PermissionState, channel: Channel): boolean {
    return (
        can_administer_channel(state, channel) ||
        has_permission(state, state.realm.realm_can_move_messages_between_topics_group, true) ||
        has_permission(state, channel.can_move_messages_within_channel_group, true)
    );
}

// As stream_data.user_can_move_messages_out_of_channel.
function can_move_messages_out_of_channel(state: PermissionState, channel: Channel): boolean {
    return (
        can_administer_channel(state, channel) ||
        has_permission(state, state.realm.realm_can_move_messages_between_channels_group, false) ||
        has_permission(state, channel.can_move_messages_out_of_channel_group, true)
    );
}

// As stream_data.can_resolve_topics. Before feature level 367,
// resolving a topic was moving its messages to another topic.
export function can_resolve_topics(state: PermissionState, channel: Channel): boolean {
    const realm_group = state.realm.realm_can_resolve_topics_group;
    if (realm_group === undefined) {
        return can_move_messages_within_channel(state, channel);
    }
    return (
        has_permission(state, realm_group, true) ||
        has_permission(state, channel.can_resolve_topics_group, true)
    );
}

// As the topic actions popover's can_move_topic: whether the user
// may move a topic to another channel, and so also rename it.
export function can_move_topic(state: PermissionState, channel: Channel): boolean {
    return can_move_messages_out_of_channel(state, channel);
}

// As the topic actions popover's can_rename_topic.
export function can_rename_topic(state: PermissionState, channel: Channel): boolean {
    return (
        !is_empty_topic_only_channel(channel, state.realm) &&
        can_move_messages_within_channel(state, channel)
    );
}

// As the topic actions popover's is_realm_admin: only organization
// administrators may delete a topic.
export function can_delete_topic(state: PermissionState): boolean {
    const role = state.users[state.current_user_id]?.role;
    return role !== undefined && role <= administrator_role;
}

// As message_edit.is_content_editable.
export function is_content_editable(state: PermissionState, message: Message): boolean {
    return (
        is_editable_ignoring_permissions(message) &&
        state.realm.realm_allow_message_editing &&
        sent_by_me(state, message) &&
        within_limit(message, state.realm.realm_message_content_edit_limit_seconds)
    );
}

// As message_edit.is_topic_editable: whether the user may move the
// message to another topic of its channel.
export function is_topic_editable(state: PermissionState, message: Message): boolean {
    if (!is_editable_ignoring_permissions(message) || message.type !== "stream") {
        return false;
    }
    const channel = state.channels[message.stream_id];
    if (
        channel === undefined ||
        is_empty_topic_only_channel(channel, state.realm) ||
        !can_move_messages_within_channel(state, channel)
    ) {
        return false;
    }
    // Moderators may move messages within a channel at any time.
    return (
        is_moderator(state) ||
        within_limit(message, state.realm.realm_move_messages_within_stream_limit_seconds)
    );
}

// As message_edit.is_stream_editable: whether the user may move the
// message to another channel.
export function is_channel_editable(state: PermissionState, message: Message): boolean {
    if (!is_editable_ignoring_permissions(message) || message.type !== "stream") {
        return false;
    }
    const channel = state.channels[message.stream_id];
    if (channel === undefined || !can_move_messages_out_of_channel(state, channel)) {
        return false;
    }
    return (
        is_moderator(state) ||
        within_limit(message, state.realm.realm_move_messages_between_streams_limit_seconds)
    );
}

// As message_edit.can_move_message.
export function can_move_message(state: PermissionState, message: Message): boolean {
    return is_topic_editable(state, message) || is_channel_editable(state, message);
}

// As message_delete.get_deletability. The web app also lets the
// owner of a bot delete the bot's messages; this client does not
// know bots' owners yet.
export function can_delete_message(state: PermissionState, message: Message): boolean {
    if (has_permission(state, state.realm.realm_can_delete_any_message_group, false)) {
        return true;
    }
    const channel = message.type === "stream" ? state.channels[message.stream_id] : undefined;
    if (
        channel !== undefined &&
        has_permission(state, channel.can_delete_any_message_group, true)
    ) {
        return true;
    }
    if (!sent_by_me(state, message) || message.is_local_echo) {
        return false;
    }
    if (
        !has_permission(state, state.realm.realm_can_delete_own_message_group, true) &&
        (channel === undefined ||
            !has_permission(state, channel.can_delete_own_message_group, true))
    ) {
        return false;
    }
    return within_limit(message, state.realm.realm_message_content_delete_limit_seconds);
}

// As the web app's message actions menu: a message the user read can
// be marked as unread, except in channels the user is not subscribed
// to, since the server keeps no unread messages there.
export function can_mark_as_unread(
    state: Pick<AppState, "channels" | "unread_message_ids">,
    message: Message,
): boolean {
    return (
        !message.is_local_echo &&
        state.unread_message_ids[message.id] === undefined &&
        (message.type === "private" || state.channels[message.stream_id] !== undefined)
    );
}
