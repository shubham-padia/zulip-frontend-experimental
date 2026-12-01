// Membership of user groups and group-setting values, as in
// zulip/zulip's web/src/user_groups.ts (Apache-2.0). See
// https://zulip.com/api/group-setting-values.

import type {AppState, GroupSettingValue, UserGroup} from "./types.ts";

type GroupsState = Pick<AppState, "user_groups">;

// The ids of a group and of every group under it.
function get_recursive_subgroup_ids(group_id: number, state: GroupsState): Set<number> {
    const seen = new Set<number>();
    const pending = [group_id];
    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
        if (seen.has(next)) {
            continue;
        }
        seen.add(next);
        pending.push(...(state.user_groups[next]?.direct_subgroup_ids ?? []));
    }
    return seen;
}

export function get_recursive_group_members(group: UserGroup, state: GroupsState): Set<number> {
    const members = new Set<number>();
    const group_ids = get_recursive_subgroup_ids(group.id, state);
    for (const group_id of group_ids) {
        const group_members = state.user_groups[group_id]?.members ?? [];
        for (const user_id of group_members) {
            members.add(user_id);
        }
    }
    return members;
}

export function is_user_in_group(group_id: number, user_id: number, state: GroupsState): boolean {
    for (const id of get_recursive_subgroup_ids(group_id, state)) {
        if (state.user_groups[id]?.members.includes(user_id) === true) {
            return true;
        }
    }
    return false;
}

export function is_user_in_setting_group(
    setting_value: GroupSettingValue,
    user_id: number,
    state: GroupsState,
): boolean {
    if (typeof setting_value === "number") {
        return is_user_in_group(setting_value, user_id, state);
    }
    return (
        setting_value.direct_members.includes(user_id) ||
        setting_value.direct_subgroups.some((group_id) =>
            is_user_in_group(group_id, user_id, state),
        )
    );
}

export function get_user_ids_in_setting_group(
    setting_value: GroupSettingValue,
    state: GroupsState,
): Set<number> {
    const user_ids = new Set<number>();
    const group_ids =
        typeof setting_value === "number" ? [setting_value] : setting_value.direct_subgroups;
    if (typeof setting_value !== "number") {
        for (const user_id of setting_value.direct_members) {
            user_ids.add(user_id);
        }
    }
    for (const group_id of group_ids) {
        const group = state.user_groups[group_id];
        if (group !== undefined) {
            for (const user_id of get_recursive_group_members(group, state)) {
                user_ids.add(user_id);
            }
        }
    }
    return user_ids;
}

// As the web app's is_setting_group_empty: whether no one, through
// any subgroup, is in the setting's group.
export function is_setting_group_empty(
    setting_value: GroupSettingValue,
    state: GroupsState,
): boolean {
    return get_user_ids_in_setting_group(setting_value, state).size === 0;
}
