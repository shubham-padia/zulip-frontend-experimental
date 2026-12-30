// Who may create, change, join and leave user groups, as zulip/
// zulip's web/src/settings_data.ts and group_permission_settings.ts
// (Apache-2.0) decide. See https://zulip.com/help/manage-user-groups.

import type {GroupPermissionSetting} from "../api/user_groups.ts";
import {user_has_permission_for_group_setting} from "../state/permissions.ts";
import type {AppState, UserGroup} from "../state/types.ts";
import {get_user_ids_in_setting_group} from "../state/user_groups.ts";

export type GroupPermissionState = Pick<
    AppState,
    "realm" | "current_user_id" | "users" | "user_groups"
>;

// In the order the web app lists them.
export const group_permission_settings: GroupPermissionSetting[] = [
    "can_manage_group",
    "can_mention_group",
    "can_add_members_group",
    "can_remove_members_group",
    "can_join_group",
    "can_leave_group",
];

function has_setting_permission(
    state: GroupPermissionState,
    group: UserGroup,
    setting: GroupPermissionSetting,
): boolean {
    return user_has_permission_for_group_setting(group[setting], setting, "group", state);
}

export function can_create_user_groups(state: GroupPermissionState): boolean {
    return user_has_permission_for_group_setting(
        state.realm.realm_can_create_groups,
        "can_create_groups",
        "realm",
        state,
    );
}

export function can_manage_user_group(state: GroupPermissionState, group: UserGroup): boolean {
    return (
        user_has_permission_for_group_setting(
            state.realm.realm_can_manage_all_groups,
            "can_manage_all_groups",
            "realm",
            state,
        ) || has_setting_permission(state, group, "can_manage_group")
    );
}

// Everyone who may administer the group, as can_manage_user_group has
// it. Guests never may, and nobody may administer a role.
export function get_group_manager_ids(state: GroupPermissionState, group: UserGroup): Set<number> {
    if (group.is_system_group) {
        return new Set();
    }
    return new Set(
        [group.can_manage_group, state.realm.realm_can_manage_all_groups].flatMap((setting) =>
            [...get_user_ids_in_setting_group(setting, state)].filter(
                (user_id) => state.users[user_id]?.is_guest !== true,
            ),
        ),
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
