// What one person may do in a channel, with its settings as they would
// be saved, and with what the organization's settings and their role
// allow in every channel.

import type {GroupSettingType} from "../state/group_permission_settings.ts";
import {user_has_permission_for_group_setting} from "../state/permissions.ts";
import type {AppState, GroupSettingValue, User} from "../state/types.ts";
import {ROLE_ADMINISTRATOR} from "../user_roles.ts";

import type {ChannelPrivacy} from "./channel_permissions.ts";
import type {ChannelGroupSettingName} from "./channel_settings_data.ts";

type PersonState = Pick<AppState, "users" | "current_user_id" | "user_groups" | "realm">;

export function person_may(
    state: PersonState,
    user: User,
    setting: ChannelGroupSettingName,
    channel: {
        privacy: ChannelPrivacy;
        value: (name: ChannelGroupSettingName) => GroupSettingValue;
    },
): boolean {
    const has = (value: GroupSettingValue, name: string, type: GroupSettingType): boolean =>
        user_has_permission_for_group_setting(value, name, type, state, user.user_id);
    const allowed_here = (name: ChannelGroupSettingName): boolean =>
        has(channel.value(name), name, "stream");
    const administers = (): boolean =>
        user.role <= ROLE_ADMINISTRATOR || allowed_here("can_administer_channel_group");
    const {realm} = state;
    switch (setting) {
        case "can_subscribe_group":
            return (
                channel.privacy === "web_public" ||
                (channel.privacy === "public" && !user.is_guest) ||
                allowed_here("can_subscribe_group") ||
                allowed_here("can_add_subscribers_group")
            );
        case "can_add_subscribers_group":
            return (
                administers() ||
                allowed_here(setting) ||
                has(realm.realm_can_add_subscribers_group, "can_add_subscribers_group", "realm")
            );
        case "can_remove_subscribers_group":
            return administers() || allowed_here(setting);
        case "can_send_message_group":
            return allowed_here(setting);
        case "can_create_topic_group":
            return allowed_here("can_send_message_group") && allowed_here(setting);
        case "can_move_messages_within_channel_group":
            return (
                administers() ||
                allowed_here(setting) ||
                has(
                    realm.realm_can_move_messages_between_topics_group,
                    "can_move_messages_between_topics_group",
                    "realm",
                )
            );
        case "can_move_messages_out_of_channel_group":
            return (
                administers() ||
                allowed_here(setting) ||
                has(
                    realm.realm_can_move_messages_between_channels_group,
                    "can_move_messages_between_channels_group",
                    "realm",
                )
            );
        case "can_resolve_topics_group":
            return (
                allowed_here(setting) ||
                has(realm.realm_can_resolve_topics_group, "can_resolve_topics_group", "realm")
            );
        case "can_delete_any_message_group":
            return (
                allowed_here(setting) ||
                has(
                    realm.realm_can_delete_any_message_group,
                    "can_delete_any_message_group",
                    "realm",
                )
            );
        case "can_delete_own_message_group":
            return (
                person_may(state, user, "can_delete_any_message_group", channel) ||
                allowed_here(setting) ||
                has(
                    realm.realm_can_delete_own_message_group,
                    "can_delete_own_message_group",
                    "realm",
                )
            );
    }
    return administers();
}
