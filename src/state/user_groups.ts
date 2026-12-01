// Membership of user groups and group-setting values, as in
// zulip/zulip's web/src/user_groups.ts (Apache-2.0). See
// https://zulip.com/api/group-setting-values.

import type {AppState, GroupSettingValue, UserGroup} from "./types.ts";

type GroupsState = Pick<AppState, "user_groups">;

// The groups the web app's get_all_realm_user_groups lists, by id:
// the active ones, without the group of everyone on the internet, and
// without full members when everyone is a full member.
export function get_all_realm_user_groups(
    state: GroupsState & {realm: Pick<AppState["realm"], "realm_waiting_period_threshold">},
): UserGroup[] {
    return Object.values(state.user_groups)
        .filter(
            (group) =>
                !group.deactivated &&
                group.name !== "role:internet" &&
                !(
                    group.name === "role:fullmembers" &&
                    state.realm.realm_waiting_period_threshold === 0
                ),
        )
        .toSorted((a, b) => a.id - b.id);
}

// Group names, as the web app's, ignore case.
export function get_user_group_from_name(name: string, state: GroupsState): UserGroup | undefined {
    const key = name.toLowerCase();
    return Object.values(state.user_groups).find((group) => group.name.toLowerCase() === key);
}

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

// As the web app's is_user_group_mention_disallowed: the server
// rejects a message that mentions, not silently, an active group the
// user may not mention.
export function is_user_group_mention_disallowed(
    name: string,
    state: GroupsState & Pick<AppState, "current_user_id">,
): boolean {
    const group = get_user_group_from_name(name, state);
    return (
        group !== undefined &&
        !group.deactivated &&
        !is_user_in_setting_group(group.can_mention_group, state.current_user_id, state)
    );
}
