// What saving a channel's permissions sends for its group settings.

import {group_setting_value_schema} from "../api/register.ts";
import type {ChannelInfo, GroupSettingValue} from "../state/types.ts";

import type {ChannelGroupSettingName} from "./channel_settings_data.ts";

const group_setting_names: readonly ChannelGroupSettingName[] = [
    "can_subscribe_group",
    "can_add_subscribers_group",
    "can_remove_subscribers_group",
    "can_send_message_group",
    "can_create_topic_group",
    "can_move_messages_within_channel_group",
    "can_move_messages_out_of_channel_group",
    "can_resolve_topics_group",
    "can_delete_any_message_group",
    "can_delete_own_message_group",
    "can_administer_channel_group",
];

// The PATCH parameters of the group settings among a subsection's
// changes, each as {new, old}.
export function group_setting_params(
    changes: Record<string, unknown>,
    channel: ChannelInfo,
): Record<string, {new: GroupSettingValue; old: GroupSettingValue}> {
    const params: Record<string, {new: GroupSettingValue; old: GroupSettingValue}> = {};
    for (const name of group_setting_names) {
        const parsed = group_setting_value_schema.safeParse(changes[name]);
        if (parsed.success) {
            params[name] = {new: parsed.data, old: channel[name]};
        }
    }
    return params;
}
