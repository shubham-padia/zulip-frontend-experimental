// Membership of user groups and group-setting values, as in
// zulip/zulip's web/src/user_groups.ts (Apache-2.0). See
// https://zulip.com/api/group-setting-values.

import {$t, intl} from "../i18n.ts";
import {lower_same} from "../util.ts";

import type {AppState, GroupSettingValue, UserGroup} from "./types.ts";

type GroupsState = Pick<AppState, "user_groups">;

function by_id(a: UserGroup, b: UserGroup): number {
    return a.id - b.id;
}

// The organization's own groups, without the system groups.
export function get_realm_user_groups(
    state: GroupsState,
    include_deactivated = false,
): UserGroup[] {
    return Object.values(state.user_groups)
        .filter((group) => !group.is_system_group && (include_deactivated || !group.deactivated))
        .toSorted(by_id);
}

// The active groups, without the group of everyone on the internet,
// and without full members when everyone is a full member.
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
        .toSorted(by_id);
}

// Group names, as the web app's, ignore case.
export function get_user_group_from_name(name: string, state: GroupsState): UserGroup | undefined {
    return Object.values(state.user_groups).find((group) => lower_same(group.name, name));
}

// The ids of the groups under a group, at any depth. A set's iterator
// also visits what is added to the set during the loop.
export function get_recursive_subgroups(group: UserGroup, state: GroupsState): Set<number> {
    const subgroup_ids = new Set(group.direct_subgroup_ids);
    for (const subgroup_id of subgroup_ids) {
        const direct_subgroup_ids = state.user_groups[subgroup_id]?.direct_subgroup_ids ?? [];
        for (const id of direct_subgroup_ids) {
            // eslint-disable-next-line unicorn/no-loop-iterable-mutation
            subgroup_ids.add(id);
        }
    }
    return subgroup_ids;
}

export function is_subgroup_of_target_group(
    target_group_id: number,
    subgroup_id: number,
    state: GroupsState,
): boolean {
    const target_group = state.user_groups[target_group_id];
    return (
        target_group !== undefined &&
        (target_group.direct_subgroup_ids.includes(subgroup_id) ||
            get_recursive_subgroups(target_group, state).has(subgroup_id))
    );
}

export function get_recursive_group_members(group: UserGroup, state: GroupsState): Set<number> {
    const members = new Set(group.members);
    for (const subgroup_id of get_recursive_subgroups(group, state)) {
        const subgroup_members = state.user_groups[subgroup_id]?.members ?? [];
        for (const user_id of subgroup_members) {
            members.add(user_id);
        }
    }
    return members;
}

// Whether a group and those under it have more members than max_size.
// Stops counting there, as an organization may have 10,000s of users.
export function is_group_larger_than(
    group: UserGroup,
    max_size: number,
    state: GroupsState,
): boolean {
    if (group.members.length > max_size) {
        return true;
    }
    const members = new Set(group.members);
    for (const subgroup_id of get_recursive_subgroups(group, state)) {
        const subgroup_members = state.user_groups[subgroup_id]?.members ?? [];
        for (const user_id of subgroup_members) {
            members.add(user_id);
            if (members.size > max_size) {
                return true;
            }
        }
    }
    return false;
}

// Whether a group may become a subgroup of another: it is active, not
// its subgroup yet, and does not contain it.
export function check_group_can_be_subgroup(
    subgroup: UserGroup,
    target_group: UserGroup,
    state: GroupsState,
): boolean {
    return (
        !subgroup.deactivated &&
        subgroup.id !== target_group.id &&
        !target_group.direct_subgroup_ids.includes(subgroup.id) &&
        !get_recursive_subgroups(subgroup, state).has(target_group.id)
    );
}

// The groups that may become subgroups of a group.
export function get_potential_subgroups(
    target_group: UserGroup,
    state: Parameters<typeof get_all_realm_user_groups>[0],
): UserGroup[] {
    return get_all_realm_user_groups(state).filter((group) =>
        check_group_can_be_subgroup(group, target_group, state),
    );
}

export function is_user_in_group(group_id: number, user_id: number, state: GroupsState): boolean {
    const group = state.user_groups[group_id];
    if (group === undefined) {
        return false;
    }
    if (group.members.includes(user_id)) {
        return true;
    }
    for (const subgroup_id of get_recursive_subgroups(group, state)) {
        if (state.user_groups[subgroup_id]?.members.includes(user_id) === true) {
            return true;
        }
    }
    return false;
}

// The organization's own groups that a user is in, directly or through
// a subgroup.
export function get_user_groups_of_user(
    user_id: number,
    state: GroupsState,
    include_deactivated = false,
): UserGroup[] {
    return get_realm_user_groups(state, include_deactivated).filter((group) =>
        is_user_in_group(group.id, user_id, state),
    );
}

// The groups under a group that a user is a direct member of.
export function get_associated_subgroups(
    group: UserGroup,
    user_id: number,
    state: GroupsState,
): UserGroup[] {
    return [...get_recursive_subgroups(group, state)].flatMap((group_id) => {
        const subgroup = state.user_groups[group_id];
        return subgroup?.members.includes(user_id) === true ? subgroup : [];
    });
}

export function format_group_list(groups: readonly UserGroup[]): string {
    return intl.formatList(
        groups.map((group) => get_display_group_name(group.name)),
        {style: "short"},
    );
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

export function is_setting_group_set_to_nobody_group(
    setting_value: GroupSettingValue,
    state: GroupsState,
): boolean {
    return typeof setting_value === "number"
        ? state.user_groups[setting_value]?.name === "role:nobody"
        : setting_value.direct_members.length === 0 && setting_value.direct_subgroups.length === 0;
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

// The names of the system groups, as the web app shows them.
export function get_display_group_name(group_name: string): string {
    switch (group_name) {
        case "role:internet":
            return $t({defaultMessage: "Everyone on the internet"});
        case "role:everyone":
            return $t({defaultMessage: "Everyone including guests"});
        case "role:members":
            return $t({defaultMessage: "Everyone except guests"});
        case "role:fullmembers":
            return $t({defaultMessage: "Full members"});
        case "role:moderators":
            return $t({defaultMessage: "Moderators"});
        case "role:administrators":
            return $t({defaultMessage: "Administrators"});
        case "role:owners":
            return $t({defaultMessage: "Owners"});
        case "role:nobody":
            return $t({defaultMessage: "Nobody"});
    }
    return group_name;
}
