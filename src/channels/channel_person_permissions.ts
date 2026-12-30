// What one person may do in a channel, with its settings as they would
// be saved, as zulip/zulip's zerver/lib/streams.py, message.py and
// zerver/actions/message_edit.py (Apache-2.0) decide.

import {$t} from "../i18n.ts";
import {user_has_permission_for_group_setting} from "../state/permissions.ts";
import type {AppState, GroupSettingValue, User} from "../state/types.ts";
import {ROLE_ADMINISTRATOR} from "../user_roles.ts";

import type {ChannelPrivacy} from "./channel_permissions.ts";
import type {ChannelGroupSettingName} from "./channel_settings_data.ts";

type PersonState = Pick<AppState, "users" | "current_user_id" | "user_groups" | "realm">;

export type CheckedChannel = {
    privacy: ChannelPrivacy;
    // Whether subscribers can read messages sent before they joined.
    shares_history: boolean;
    // Whether all messages go to "general chat".
    has_only_general_chat: boolean;
    is_archived: boolean;
    value: (name: ChannelGroupSettingName) => GroupSettingValue;
};

// As user_has_permission_for_group_setting, for a channel's settings.
function has_setting(
    state: PersonState,
    user: User,
    name: ChannelGroupSettingName,
    channel: CheckedChannel,
): boolean {
    return user_has_permission_for_group_setting(
        channel.value(name),
        name,
        "stream",
        state,
        user.user_id,
    );
}

// The server lets no guest subscribe, not even to a web-public channel.
function may_subscribe(state: PersonState, user: User, channel: CheckedChannel): boolean {
    return (
        !user.is_guest &&
        (channel.privacy !== "private" ||
            has_setting(state, user, "can_subscribe_group", channel) ||
            has_setting(state, user, "can_add_subscribers_group", channel))
    );
}

// Whether the person can read the channel's messages, as
// user_has_content_access. Being an administrator is not enough.
function person_has_content_access(
    state: PersonState,
    user: User,
    channel: CheckedChannel,
    is_subscribed: boolean,
): boolean {
    return channel.privacy === "web_public" || is_subscribed || may_subscribe(state, user, channel);
}

// What the allowed permissions alone do not explain.
export function person_check_notes(
    state: PersonState,
    user: User,
    channel: CheckedChannel,
    is_subscribed: boolean,
): string[] {
    const notes: string[] = [];
    if (!person_has_content_access(state, user, channel, is_subscribed)) {
        notes.push(
            $t({
                defaultMessage:
                    "They are not subscribed and cannot read the messages here, so they cannot post, move or delete any either.",
            }),
        );
    } else if (channel.privacy === "private" && !channel.shares_history && !channel.is_archived) {
        notes.push(
            $t({
                defaultMessage:
                    "Even where allowed, they can only post while subscribed, and only move or delete messages sent while they were subscribed.",
            }),
        );
    }
    if (user.is_guest && has_setting(state, user, "can_remove_subscribers_group", channel)) {
        notes.push($t({defaultMessage: "Guests can never unsubscribe others."}));
    }
    if (user.is_guest && channel.privacy === "web_public" && !is_subscribed) {
        notes.push(
            $t({
                defaultMessage:
                    "Guests who are not subscribed cannot move, resolve or delete messages.",
            }),
        );
    }
    if (channel.is_archived) {
        notes.push(
            $t({
                defaultMessage:
                    "The channel is archived, so nobody can post, or move or delete its messages.",
            }),
        );
    } else if (channel.has_only_general_chat) {
        notes.push(
            $t({
                defaultMessage:
                    "All messages here go to general chat, so nobody can start, resolve or change topics.",
            }),
        );
    }
    return notes;
}

// Actions on the channel's messages, all of which archiving ends.
const MESSAGE_SETTINGS: ReadonlySet<ChannelGroupSettingName> = new Set([
    "can_send_message_group",
    "can_create_topic_group",
    "can_move_messages_within_channel_group",
    "can_move_messages_out_of_channel_group",
    "can_resolve_topics_group",
    "can_delete_any_message_group",
    "can_delete_own_message_group",
]);
const TOPIC_SETTINGS: ReadonlySet<ChannelGroupSettingName> = new Set([
    "can_create_topic_group",
    "can_move_messages_within_channel_group",
    "can_resolve_topics_group",
]);

export function person_may(
    state: PersonState,
    user: User,
    setting: ChannelGroupSettingName,
    channel: CheckedChannel,
    is_subscribed: boolean,
): boolean {
    const allowed_here = (name: ChannelGroupSettingName): boolean =>
        has_setting(state, user, name, channel);
    const {realm} = state;
    const allowed_by_organization = (value: GroupSettingValue, name: string): boolean =>
        user_has_permission_for_group_setting(value, name, "realm", state, user.user_id);
    const administers = (): boolean =>
        user.role <= ROLE_ADMINISTRATOR || allowed_here("can_administer_channel_group");

    if (
        (channel.is_archived && MESSAGE_SETTINGS.has(setting)) ||
        (channel.has_only_general_chat && TOPIC_SETTINGS.has(setting))
    ) {
        return false;
    }
    if (setting === "can_administer_channel_group") {
        return administers();
    }
    if (setting === "can_subscribe_group") {
        return may_subscribe(state, user, channel);
    }
    if (setting === "can_remove_subscribers_group" && administers()) {
        return true;
    }

    if (setting === "can_send_message_group") {
        // Where the history is not shared, only subscribers may post.
        const has_access =
            is_subscribed ||
            (person_has_content_access(state, user, channel, is_subscribed) &&
                (channel.privacy !== "private" || channel.shares_history));
        return has_access && allowed_here(setting);
    }
    if (setting === "can_create_topic_group") {
        return (
            person_may(state, user, "can_send_message_group", channel, is_subscribed) &&
            allowed_here(setting)
        );
    }

    // As has_message_access, by which guests may read but not change
    // the messages of a web-public channel they are not subscribed to.
    if (!is_subscribed && !may_subscribe(state, user, channel)) {
        return false;
    }
    switch (setting) {
        case "can_remove_subscribers_group":
            // The server refuses guests, though the setting may name
            // them.
            return !user.is_guest && allowed_here(setting);
        case "can_add_subscribers_group":
            return (
                administers() ||
                allowed_here(setting) ||
                allowed_by_organization(
                    realm.realm_can_add_subscribers_group,
                    "can_add_subscribers_group",
                )
            );
        case "can_move_messages_within_channel_group":
            return (
                administers() ||
                allowed_here(setting) ||
                allowed_by_organization(
                    realm.realm_can_move_messages_between_topics_group,
                    "can_move_messages_between_topics_group",
                )
            );
        case "can_move_messages_out_of_channel_group":
            return (
                administers() ||
                allowed_here(setting) ||
                allowed_by_organization(
                    realm.realm_can_move_messages_between_channels_group,
                    "can_move_messages_between_channels_group",
                )
            );
        case "can_resolve_topics_group":
            return (
                allowed_here(setting) ||
                allowed_by_organization(
                    realm.realm_can_resolve_topics_group,
                    "can_resolve_topics_group",
                )
            );
        case "can_delete_any_message_group":
            return (
                allowed_here(setting) ||
                allowed_by_organization(
                    realm.realm_can_delete_any_message_group,
                    "can_delete_any_message_group",
                )
            );
        case "can_delete_own_message_group":
            break;
    }
    return (
        person_may(state, user, "can_delete_any_message_group", channel, is_subscribed) ||
        allowed_here(setting) ||
        allowed_by_organization(
            realm.realm_can_delete_own_message_group,
            "can_delete_own_message_group",
        )
    );
}
