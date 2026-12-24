// The permissions of a new channel, at first the server's defaults.

import {get_group_permission_setting_config} from "../state/group_permission_settings.ts";
import type {AppState, ChannelTopicsPolicy, GroupSettingValue} from "../state/types.ts";
import {get_user_group_from_name} from "../state/user_groups.ts";

import {channel_permission_sections} from "./channel_permission_sections.ts";
import {can_set_realm_limited_setting} from "./channel_permissions.ts";
import type {ChannelGroupSettingName, RetentionChoice} from "./channel_settings_data.ts";

export type NewChannelGroupSettings = Record<string, GroupSettingValue>;

// The settings of "Advanced configuration".
export type NewChannelPermissions = {
    group_settings: NewChannelGroupSettings;
    topics_policy: ChannelTopicsPolicy;
    retention_choice: RetentionChoice;
    retention_days: string;
};

// The message deletion settings also need the organization's
// permission. Users without it create the channel with the server's
// defaults for them.
const realm_limited_settings: ReadonlySet<ChannelGroupSettingName> = new Set([
    "can_delete_any_message_group",
    "can_delete_own_message_group",
]);

// Each channel group setting the server supports that the user may
// set, at its default, as the web app's
// create_stream_group_setting_widget: a system group, or for
// "channel_creator", the creator alone.
export function default_channel_group_settings(state: AppState): NewChannelGroupSettings {
    const may_set_delete_policy = can_set_realm_limited_setting(
        state,
        undefined,
        "realm_can_set_delete_message_policy_group",
    );
    const settings: NewChannelGroupSettings = {};
    for (const section of channel_permission_sections()) {
        for (const {name} of section.fields) {
            if (realm_limited_settings.has(name) && !may_set_delete_policy) {
                continue;
            }
            const default_group_name = get_group_permission_setting_config(
                name,
                "stream",
                state,
            )?.default_group_name;
            if (default_group_name === "channel_creator") {
                settings[name] = {direct_members: [state.current_user_id], direct_subgroups: []};
                continue;
            }
            const group =
                default_group_name === undefined
                    ? undefined
                    : get_user_group_from_name(default_group_name, state);
            if (group !== undefined) {
                settings[name] = group.id;
            }
        }
    }
    return settings;
}

export function default_channel_permissions(state: AppState): NewChannelPermissions {
    return {
        group_settings: default_channel_group_settings(state),
        topics_policy: "inherit",
        retention_choice: "realm_default",
        retention_days: "",
    };
}
