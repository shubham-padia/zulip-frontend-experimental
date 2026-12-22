// The data the user groups overlay shows, as zulip/zulip's web/src/
// user_groups.ts and user_group_edit.ts (Apache-2.0) compute it.

import {intl} from "../i18n.ts";
import type {AppState, GroupSettingValue, UserGroup} from "../state/types.ts";
import {is_user_in_group} from "../state/user_groups.ts";
import {get_display_group_name} from "../typeahead/people_ranking.ts";

import type {GroupsTab} from "./groups_route.ts";

type GroupsState = Pick<AppState, "user_groups" | "current_user_id">;
type RolesState = GroupsState & {
    realm: Pick<AppState["realm"], "realm_waiting_period_threshold">;
};

// Whether the list shows active groups, deactivated ones, or both,
// as the web app's filter dropdown.
export type GroupVisibility = "active" | "deactivated" | "all";

// The roles, from everyone to the owners, as the web app's
// get_system_groups_list. Nobody and everyone on the internet are no
// role, nor are full members when everyone is one.
const role_group_names = [
    "role:everyone",
    "role:members",
    "role:fullmembers",
    "role:moderators",
    "role:administrators",
    "role:owners",
];

export function compare_group_names(a: UserGroup, b: UserGroup): number {
    return a.name.localeCompare(b.name);
}

export function get_group_by_name(state: GroupsState, name: string): UserGroup | undefined {
    const key = name.toLowerCase();
    return Object.values(state.user_groups).find((group) => group.name.toLowerCase() === key);
}

export function get_system_group(state: GroupsState, name: string): UserGroup | undefined {
    return Object.values(state.user_groups).find(
        (group) => group.is_system_group && group.name === name,
    );
}

// The groups of a tab, before filtering.
export function get_tab_groups(state: RolesState, tab: GroupsTab): UserGroup[] {
    if (tab === "roles") {
        return role_group_names
            .filter(
                (name) =>
                    name !== "role:fullmembers" || state.realm.realm_waiting_period_threshold > 0,
            )
            .map((name) => get_system_group(state, name))
            .filter((group) => group !== undefined);
    }
    return Object.values(state.user_groups)
        .filter(
            (group) =>
                !group.is_system_group &&
                (tab === "all" || is_user_in_group(group.id, state.current_user_id, state)),
        )
        .toSorted(compare_group_names);
}

// Whether the tab has both active and deactivated groups, the only
// case in which the web app offers to filter them.
export function has_both_visibilities(groups: readonly UserGroup[]): boolean {
    return groups.some((group) => group.deactivated) && groups.some((group) => !group.deactivated);
}

export function filter_groups(
    groups: readonly UserGroup[],
    options: {filter: string; visibility: GroupVisibility},
): UserGroup[] {
    const query = options.filter.trim().toLocaleLowerCase();
    const visibility = has_both_visibilities(groups) ? options.visibility : "all";
    return groups.filter(
        (group) =>
            (visibility === "all" || group.deactivated === (visibility === "deactivated")) &&
            (get_display_group_name(group.name).toLocaleLowerCase().includes(query) ||
                group.description.toLocaleLowerCase().includes(query)),
    );
}

// The groups under a group, at any depth.
export function get_recursive_subgroup_ids(state: GroupsState, group: UserGroup): Set<number> {
    const result = new Set<number>();
    const pending = [...group.direct_subgroup_ids];
    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
        if (!result.has(next)) {
            result.add(next);
            pending.push(...(state.user_groups[next]?.direct_subgroup_ids ?? []));
        }
    }
    return result;
}

// The names of the subgroups through which the user is in a group they
// are not a direct member of, as the web app's
// get_associated_subgroups and format_group_list.
export function associated_subgroup_names(state: GroupsState, group: UserGroup): string {
    const names = [...get_recursive_subgroup_ids(state, group)].flatMap((group_id) => {
        const subgroup = state.user_groups[group_id];
        return subgroup?.members.includes(state.current_user_id) === true
            ? get_display_group_name(subgroup.name)
            : [];
    });
    return intl.formatList(names, {style: "short"});
}

// As the web app's check_group_can_be_subgroup: an active group that
// is not the group itself, not yet its subgroup, and does not contain
// it.
export function can_be_subgroup(
    state: GroupsState,
    subgroup: UserGroup,
    group: UserGroup | undefined,
): boolean {
    if (subgroup.deactivated || subgroup.name === "role:internet") {
        return false;
    }
    if (group === undefined) {
        return true;
    }
    return (
        subgroup.id !== group.id &&
        !group.direct_subgroup_ids.includes(subgroup.id) &&
        !get_recursive_subgroup_ids(state, subgroup).has(group.id)
    );
}

// The users and groups of a group setting, or of a group's members,
// as the web app's pill inputs hold them.
export type MemberSelection = {
    user_ids: number[];
    group_ids: number[];
    // Channels whose subscribers become members.
    channel_ids?: number[];
};

// Who a new group is to have.
export type ChosenMembers = {
    selection: MemberSelection;
    // Users and groups that the selection stands for, but that are
    // left out.
    removed_user_ids: number[];
    removed_group_ids: number[];
};

export function has_direct_members(group: UserGroup | undefined): boolean {
    return group !== undefined && group.members.length + group.direct_subgroup_ids.length > 0;
}

// As expand_group_pill in the web app's add_group_members_pill.ts:
// the group's own members and groups take its place.
export function replace_group_with_members(
    state: GroupsState,
    selection: MemberSelection,
    group_id: number,
): MemberSelection {
    const group = state.user_groups[group_id];
    if (group === undefined) {
        return selection;
    }
    return {
        ...selection,
        user_ids: [...new Set([...selection.user_ids, ...group.members])],
        group_ids: [
            ...new Set([
                ...selection.group_ids.filter((id) => id !== group_id),
                ...group.direct_subgroup_ids,
            ]),
        ],
    };
}

export function selection_from_setting_value(
    state: GroupsState,
    value: GroupSettingValue,
): MemberSelection {
    if (typeof value !== "number") {
        return {user_ids: [...value.direct_members], group_ids: [...value.direct_subgroups]};
    }
    // Nobody is an empty setting.
    return state.user_groups[value]?.name === "role:nobody"
        ? {user_ids: [], group_ids: []}
        : {user_ids: [], group_ids: [value]};
}

// As the web app's get_group_setting_widget_value: one group alone is
// the group's id, and an empty setting is the group of nobody.
export function setting_value_from_selection(
    state: GroupsState,
    selection: MemberSelection,
): GroupSettingValue {
    const [group_id] = selection.group_ids;
    if (selection.user_ids.length === 0 && selection.group_ids.length <= 1) {
        return group_id ?? get_system_group(state, "role:nobody")?.id ?? 0;
    }
    return {direct_members: selection.user_ids, direct_subgroups: selection.group_ids};
}

export function same_setting_value(a: GroupSettingValue, b: GroupSettingValue): boolean {
    if (typeof a === "number" || typeof b === "number") {
        return a === b;
    }
    const same_ids = (x: number[], y: number[]): boolean =>
        x.length === y.length && x.every((id) => y.includes(id));
    return (
        same_ids(a.direct_members, b.direct_members) &&
        same_ids(a.direct_subgroups, b.direct_subgroups)
    );
}

// The value of a setting for a new group: the creator, or a system
// group.
export function default_setting_value(
    state: GroupsState,
    default_group_name: string,
): GroupSettingValue {
    if (default_group_name === "group_creator") {
        return {direct_members: [state.current_user_id], direct_subgroups: []};
    }
    return get_system_group(state, default_group_name)?.id ?? 0;
}
