// Who may edit, move, delete and mark unread a message, as zulip/zulip's
// web/src/message_edit.ts, message_delete.ts, stream_data.ts,
// settings_data.ts and popover_menus_data.ts (Apache-2.0). The server
// checks these too; the client only offers what the server would
// allow.

import {
    has_content_access,
    has_content_access_via_group_permissions,
} from "../channels/channel_permissions.ts";
import {strcmp} from "../util.ts";

import {get_channel_info, is_subscribed} from "./channel_info.ts";
import {
    can_administer_channel,
    is_current_user_guest,
    is_organization_admin,
    is_organization_moderator,
    user_has_permission_for_group_setting,
} from "./permissions.ts";
import {can_use_empty_topic, is_empty_topic_only_channel} from "./topics_policy.ts";
import type {AppState, ChannelInfo, Message} from "./types.ts";

export type PermissionState = Pick<
    AppState,
    | "realm"
    | "channels"
    | "unsubscribed_channels"
    | "archived_channels"
    | "users"
    | "user_groups"
    | "current_user_id"
    | "topics"
>;

// As the web app's move_limit_buffer: the move dialog still lets the
// user move a message this long after a time limit passed, since
// they opened it from a control that offered the move. The server
// allows the same.
export const MOVE_LIMIT_BUFFER_SECONDS = 5;

// Whether a limit, in seconds after the message was sent, has not
// passed yet. A null limit never passes.
function within_limit(message: Message, limit_seconds: number | null, buffer_seconds = 0): boolean {
    return (
        limit_seconds === null ||
        limit_seconds + buffer_seconds + (message.timestamp - Date.now() / 1000) > 0
    );
}

// In how many seconds the next time limit for editing or moving the
// message passes, if any is left.
export function seconds_to_next_limit(
    state: Pick<AppState, "realm">,
    message: Message,
): number | undefined {
    const age = Date.now() / 1000 - message.timestamp;
    const limits = [
        state.realm.realm_message_content_edit_limit_seconds,
        state.realm.realm_move_messages_within_stream_limit_seconds,
        state.realm.realm_move_messages_between_streams_limit_seconds,
    ]
        .filter((limit) => limit !== null)
        .filter((limit) => limit > age);
    return limits.length === 0 ? undefined : Math.min(...limits) - age;
}

// As message_edit.is_message_editable_ignoring_permissions: neither
// messages nor edits that the server has not confirmed can be changed.
function is_editable_ignoring_permissions(message: Message): boolean {
    return (
        !message.is_local_echo &&
        message.failed_request !== true &&
        message.pending_edit === undefined
    );
}

function sent_by_me(state: PermissionState, message: Message): boolean {
    return message.sender_id === state.current_user_id;
}

// As stream_data.user_can_move_messages_within_channel.
export function can_move_messages_within_channel(
    state: PermissionState,
    channel: ChannelInfo,
): boolean {
    return (
        can_administer_channel(state, channel) ||
        user_has_permission_for_group_setting(
            state.realm.realm_can_move_messages_between_topics_group,
            "can_move_messages_between_topics_group",
            "realm",
            state,
        ) ||
        user_has_permission_for_group_setting(
            channel.can_move_messages_within_channel_group,
            "can_move_messages_within_channel_group",
            "stream",
            state,
        )
    );
}

// As stream_data.user_can_move_messages_out_of_channel.
function can_move_messages_out_of_channel(state: PermissionState, channel: ChannelInfo): boolean {
    return (
        can_administer_channel(state, channel) ||
        user_has_permission_for_group_setting(
            state.realm.realm_can_move_messages_between_channels_group,
            "can_move_messages_between_channels_group",
            "realm",
            state,
        ) ||
        user_has_permission_for_group_setting(
            channel.can_move_messages_out_of_channel_group,
            "can_move_messages_out_of_channel_group",
            "stream",
            state,
        )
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
        user_has_permission_for_group_setting(
            realm_group,
            "can_resolve_topics_group",
            "realm",
            state,
        ) ||
        user_has_permission_for_group_setting(
            channel.can_resolve_topics_group,
            "can_resolve_topics_group",
            "stream",
            state,
        )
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
    return is_organization_admin(state);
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
// limit. The Markdown of a message with a widget, such as a poll, only
// says how the widget started.
export function is_content_editable(
    state: PermissionState,
    message: Message,
    buffer_seconds = 0,
): boolean {
    return (
        is_editable_ignoring_permissions(message) &&
        message.submessages.length === 0 &&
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
        is_organization_moderator(state) ||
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
        is_organization_moderator(state) ||
        state.realm.realm_move_messages_within_stream_limit_seconds === null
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
        is_organization_moderator(state) ||
        within_limit(
            message,
            state.realm.realm_move_messages_between_streams_limit_seconds,
            buffer_seconds,
        )
    );
}

// As stream_data.can_post_messages_in_stream, for a channel the user
// can see. Archived channels are not in the state.
export function can_post_messages_in_channel(
    state: PermissionState,
    channel: ChannelInfo,
): boolean {
    if (
        !user_has_permission_for_group_setting(
            channel.can_send_message_group,
            "can_send_message_group",
            "stream",
            state,
        )
    ) {
        return false;
    }
    if (channel.is_web_public || is_subscribed(state, channel.stream_id)) {
        return true;
    }
    if (is_current_user_guest(state)) {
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
            if (!has_content_access(state, channel)) {
                return false;
            }
            const may_rename =
                (current !== undefined && can_move_messages_within_channel(state, current)) ||
                can_move_messages_within_channel(state, channel);
            if (!may_rename) {
                if (from.topic !== "" && is_empty_topic_only_channel(channel, state.realm)) {
                    return false;
                }
                if (from.topic === "" && !can_use_empty_topic(state, channel)) {
                    return false;
                }
            }
            return can_post_messages_in_channel(state, channel);
        })
        .toSorted((a, b) => {
            const a_subscribed = is_subscribed(state, a.stream_id);
            if (a_subscribed !== is_subscribed(state, b.stream_id)) {
                return a_subscribed ? -1 : 1;
            }
            return strcmp(a.name.toLowerCase(), b.name.toLowerCase());
        });
}

// As message_edit.can_move_message.
export function can_move_message(state: PermissionState, message: Message): boolean {
    return is_topic_editable(state, message) || is_channel_editable(state, message);
}

// As message_delete.is_message_sent_by_my_bot.
function sent_by_my_bot(state: PermissionState, message: Message): boolean {
    const sender = state.users[message.sender_id];
    return sender?.is_bot === true && sender.bot_owner_id === state.current_user_id;
}

// As message_delete.get_deletability.
export function can_delete_message(state: PermissionState, message: Message): boolean {
    if (is_in_archived_channel(state, message)) {
        return false;
    }
    if (
        user_has_permission_for_group_setting(
            state.realm.realm_can_delete_any_message_group,
            "can_delete_any_message_group",
            "realm",
            state,
        )
    ) {
        return true;
    }
    const channel =
        message.type === "stream" ? get_channel_info(state, message.stream_id) : undefined;
    if (
        channel !== undefined &&
        user_has_permission_for_group_setting(
            channel.can_delete_any_message_group,
            "can_delete_any_message_group",
            "stream",
            state,
        )
    ) {
        return true;
    }
    if ((!sent_by_me(state, message) && !sent_by_my_bot(state, message)) || message.is_local_echo) {
        return false;
    }
    if (
        !user_has_permission_for_group_setting(
            state.realm.realm_can_delete_own_message_group,
            "can_delete_own_message_group",
            "realm",
            state,
        ) &&
        (channel === undefined ||
            !user_has_permission_for_group_setting(
                channel.can_delete_own_message_group,
                "can_delete_own_message_group",
                "stream",
                state,
            ))
    ) {
        return false;
    }
    return within_limit(message, state.realm.realm_message_content_delete_limit_seconds);
}

// As the web app's message actions menu: a message the user read can
// be marked as unread, except in channels the user is not subscribed
// to, since the server keeps no unread messages there.
export function can_mark_as_unread(
    state: Pick<AppState, "channels" | "archived_channels" | "unread_message_ids">,
    message: Message,
): boolean {
    return (
        !message.is_local_echo &&
        state.unread_message_ids[message.id] === undefined &&
        (message.type === "private" || is_subscribed(state, message.stream_id))
    );
}
