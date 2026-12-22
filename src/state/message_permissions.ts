// Who may edit, move, delete and mark unread a message, as zulip/zulip's
// web/src/message_edit.ts, message_delete.ts, stream_data.ts,
// settings_data.ts and popover_menus_data.ts (Apache-2.0). The server
// checks these too; the client only offers what the server would
// allow.

import {
    has_content_access,
    has_content_access_via_group_permissions,
} from "../channels/channel_permissions.ts";
import {can_use_empty_topic, is_empty_topic_only_channel} from "../compose/compose_validate.ts";

import {get_channel_info} from "./channel_info.ts";
import type {AppState, ChannelInfo, GroupSettingValue, Message} from "./types.ts";
import {is_user_in_setting_group} from "./user_groups.ts";

export type PermissionState = Pick<
    AppState,
    | "realm"
    | "channels"
    | "unsubscribed_channels"
    | "archived_channels"
    | "users"
    | "user_groups"
    | "current_user_id"
>;

// As the web app's move_limit_buffer: the move dialog still lets the
// user move a message this long after a time limit passed, since
// they opened it from a control that offered the move. The server
// allows the same.
export const MOVE_LIMIT_BUFFER_SECONDS = 5;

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
function within_limit(message: Message, limit_seconds: number | null, buffer_seconds = 0): boolean {
    return (
        limit_seconds === null ||
        limit_seconds + buffer_seconds + (message.timestamp - Date.now() / 1000) > 0
    );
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
function can_administer_channel(state: PermissionState, channel: ChannelInfo): boolean {
    const role = state.users[state.current_user_id]?.role;
    if (role !== undefined && role <= administrator_role) {
        return true;
    }
    return has_permission(state, channel.can_administer_channel_group, false);
}

// As stream_data.user_can_move_messages_within_channel.
export function can_move_messages_within_channel(
    state: PermissionState,
    channel: ChannelInfo,
): boolean {
    return (
        can_administer_channel(state, channel) ||
        has_permission(state, state.realm.realm_can_move_messages_between_topics_group, true) ||
        has_permission(state, channel.can_move_messages_within_channel_group, true)
    );
}

// As stream_data.user_can_move_messages_out_of_channel.
function can_move_messages_out_of_channel(state: PermissionState, channel: ChannelInfo): boolean {
    return (
        can_administer_channel(state, channel) ||
        has_permission(state, state.realm.realm_can_move_messages_between_channels_group, false) ||
        has_permission(state, channel.can_move_messages_out_of_channel_group, true)
    );
}

// As stream_data.can_resolve_topics. Before feature level 367,
// resolving a topic was moving its messages to another topic.
export function can_resolve_topics(state: PermissionState, channel: ChannelInfo): boolean {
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
export function can_move_topic(state: PermissionState, channel: ChannelInfo): boolean {
    return can_move_messages_out_of_channel(state, channel);
}

// As the topic actions popover's can_rename_topic.
export function can_rename_topic(state: PermissionState, channel: ChannelInfo): boolean {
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

// Messages in archived channels can no longer be edited, deleted or
// reacted to.
export function is_in_archived_channel(
    state: Pick<AppState, "archived_channels">,
    message: Message,
): boolean {
    return message.type === "stream" && state.archived_channels[message.stream_id] !== undefined;
}

// As message_edit.is_content_editable, buffer_seconds after the time
// limit.
export function is_content_editable(
    state: PermissionState,
    message: Message,
    buffer_seconds = 0,
): boolean {
    return (
        is_editable_ignoring_permissions(message) &&
        !is_in_archived_channel(state, message) &&
        state.realm.realm_allow_message_editing &&
        sent_by_me(state, message) &&
        within_limit(message, state.realm.realm_message_content_edit_limit_seconds, buffer_seconds)
    );
}

// As message_edit.is_topic_editable: whether the user may move the
// message to another topic of its channel, buffer_seconds after the
// time limit.
export function is_topic_editable(
    state: PermissionState,
    message: Message,
    buffer_seconds = 0,
): boolean {
    if (!is_editable_ignoring_permissions(message) || message.type !== "stream") {
        return false;
    }
    const channel = get_channel_info(state, message.stream_id);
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
        within_limit(
            message,
            state.realm.realm_move_messages_within_stream_limit_seconds,
            buffer_seconds,
        )
    );
}

// Whether the server lets the user rename a topic however old its
// messages are, so that it never offers to rename only some.
export function can_rename_topics_of_any_age(state: PermissionState): boolean {
    return (
        is_moderator(state) || state.realm.realm_move_messages_within_stream_limit_seconds === null
    );
}

// As message_edit.is_stream_editable: whether the user may move the
// message to another channel, buffer_seconds after the time limit.
export function is_channel_editable(
    state: PermissionState,
    message: Message,
    buffer_seconds = 0,
): boolean {
    if (!is_editable_ignoring_permissions(message) || message.type !== "stream") {
        return false;
    }
    const channel = get_channel_info(state, message.stream_id);
    if (channel === undefined || !can_move_messages_out_of_channel(state, channel)) {
        return false;
    }
    return (
        is_moderator(state) ||
        within_limit(
            message,
            state.realm.realm_move_messages_between_streams_limit_seconds,
            buffer_seconds,
        )
    );
}

function is_subscribed(state: PermissionState, channel: ChannelInfo): boolean {
    return state.channels[channel.stream_id] !== undefined;
}

// As stream_data.can_post_messages_in_stream, for a channel the user
// can see. Archived channels are not in the state.
export function can_post_messages_in_channel(
    state: PermissionState,
    channel: ChannelInfo,
): boolean {
    if (!has_permission(state, channel.can_send_message_group, true)) {
        return false;
    }
    if (channel.is_web_public || is_subscribed(state, channel)) {
        return true;
    }
    if (state.users[state.current_user_id]?.is_guest === true) {
        return false;
    }
    if (!channel.invite_only) {
        return true;
    }
    // Users who may read a private channel through its group
    // settings may post only where they would see their message.
    return (
        channel.history_public_to_subscribers &&
        has_content_access_via_group_permissions(state, channel)
    );
}

// As stream_data.can_create_new_topics_in_stream.
export function can_create_new_topics_in_channel(
    state: PermissionState,
    channel: ChannelInfo,
): boolean {
    return has_permission(state, channel.can_create_topic_group, true);
}

// As stream_data.get_streams_for_move_messages_widget and the move
// dialog's filter of it: the channels the user may move the
// messages of a topic to, subscribed ones first, then by name. The
// topic's own channel is always there. A user who may not rename
// the topic cannot move it to a channel that needs another name:
// one of general chat only for a named topic, or one without
// general chat for general chat.
export function channels_for_move(
    state: PermissionState,
    from: {stream_id: number; topic: string},
): ChannelInfo[] {
    const current = get_channel_info(state, from.stream_id);
    const channels = [
        ...Object.values(state.channels),
        ...Object.values(state.unsubscribed_channels),
    ];
    return channels
        .filter((channel) => {
            if (channel.stream_id === from.stream_id) {
                return true;
            }
            if (!is_subscribed(state, channel) && !has_content_access(state, channel)) {
                return false;
            }
            const may_rename =
                (current !== undefined && can_move_messages_within_channel(state, current)) ||
                can_move_messages_within_channel(state, channel);
            if (!may_rename) {
                if (from.topic !== "" && is_empty_topic_only_channel(channel, state.realm)) {
                    return false;
                }
                if (from.topic === "" && !can_use_empty_topic(channel, state.realm)) {
                    return false;
                }
            }
            return can_post_messages_in_channel(state, channel);
        })
        .toSorted((a, b) => {
            const a_subscribed = is_subscribed(state, a);
            if (a_subscribed !== is_subscribed(state, b)) {
                return a_subscribed ? -1 : 1;
            }
            return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
        });
}

// As message_edit.can_move_message.
export function can_move_message(state: PermissionState, message: Message): boolean {
    return is_topic_editable(state, message) || is_channel_editable(state, message);
}

// As message_delete.get_deletability. The web app also lets the
// owner of a bot delete the bot's messages; this client does not
// know bots' owners yet.
export function can_delete_message(state: PermissionState, message: Message): boolean {
    if (is_in_archived_channel(state, message)) {
        return false;
    }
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
