// Who may create, change, join and leave user groups, as zulip/
// zulip's web/src/settings_data.ts and group_permission_settings.ts
// (Apache-2.0) decide. See https://zulip.com/help/manage-user-groups.

import type {GroupPermissionSetting} from "../api/user_groups.ts";
import type {AppState, GroupSettingValue, UserGroup} from "../state/types.ts";
import {is_user_in_setting_group} from "../state/user_groups.ts";

export type GroupPermissionState = Pick<
    AppState,
    "realm" | "current_user_id" | "users" | "user_groups"
>;

// What the server allows for each group setting of a group, as its
// server_supported_permission_settings says.
export type GroupSettingConfig = {
    // Whether the setting may include guests, through role:everyone.
    allow_everyone_group: boolean;
    // The value of a new group: a system group, or "group_creator"
    // for the user who creates it.
    default_group_name: string;
};

export const group_setting_configs: Record<GroupPermissionSetting, GroupSettingConfig> = {
    can_manage_group: {allow_everyone_group: false, default_group_name: "group_creator"},
    can_mention_group: {allow_everyone_group: true, default_group_name: "role:everyone"},
    can_add_members_group: {allow_everyone_group: false, default_group_name: "group_creator"},
    can_remove_members_group: {allow_everyone_group: false, default_group_name: "role:nobody"},
    can_join_group: {allow_everyone_group: false, default_group_name: "role:nobody"},
    can_leave_group: {allow_everyone_group: true, default_group_name: "role:everyone"},
};

// In the order the web app lists them.
export const group_permission_settings: GroupPermissionSetting[] = [
    "can_manage_group",
    "can_mention_group",
    "can_add_members_group",
    "can_remove_members_group",
    "can_join_group",
    "can_leave_group",
];

function is_guest(state: GroupPermissionState): boolean {
    return state.users[state.current_user_id]?.is_guest === true;
}

// As the web app's user_has_permission_for_group_setting. Settings
// that do not allow role:everyone never include guests.
export function has_group_permission(
    state: GroupPermissionState,
    setting_value: GroupSettingValue,
    allow_everyone_group: boolean,
): boolean {
    if (!allow_everyone_group && is_guest(state)) {
        return false;
    }
    return is_user_in_setting_group(setting_value, state.current_user_id, state);
}

function has_setting_permission(
    state: GroupPermissionState,
    group: UserGroup,
    setting: GroupPermissionSetting,
): boolean {
    return has_group_permission(
        state,
        group[setting],
        group_setting_configs[setting].allow_everyone_group,
    );
}

export function can_create_user_groups(state: GroupPermissionState): boolean {
    return has_group_permission(state, state.realm.realm_can_create_groups, false);
}

export function can_manage_user_group(state: GroupPermissionState, group: UserGroup): boolean {
    return (
        has_group_permission(state, state.realm.realm_can_manage_all_groups, false) ||
        has_setting_permission(state, group, "can_manage_group")
    );
}

export function can_add_members_to_user_group(
    state: GroupPermissionState,
    group: UserGroup,
): boolean {
    return (
        has_setting_permission(state, group, "can_add_members_group") ||
        can_manage_user_group(state, group)
    );
}

export function can_remove_members_from_user_group(
    state: GroupPermissionState,
    group: UserGroup,
): boolean {
    return (
        has_setting_permission(state, group, "can_remove_members_group") ||
        can_manage_user_group(state, group)
    );
}

export function can_join_user_group(state: GroupPermissionState, group: UserGroup): boolean {
    return (
        has_setting_permission(state, group, "can_join_group") ||
        can_add_members_to_user_group(state, group)
    );
}

export function can_leave_user_group(state: GroupPermissionState, group: UserGroup): boolean {
    return (
        has_setting_permission(state, group, "can_leave_group") ||
        can_remove_members_from_user_group(state, group)
    );
}
