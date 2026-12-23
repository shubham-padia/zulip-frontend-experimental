// The users and groups that a group setting names, and its value in
// the API: one group's id, or lists of both.

import type {AppState, GroupSettingValue} from "./types.ts";
import {get_user_group_from_name} from "./user_groups.ts";

type GroupsState = Pick<AppState, "user_groups">;

export type GroupSettingMembers = {user_ids: number[]; group_ids: number[]};

// Nobody is an empty setting.
export function get_group_setting_members(
    value: GroupSettingValue,
    state: GroupsState,
): GroupSettingMembers {
    const {direct_members, direct_subgroups} =
        typeof value === "number" ? {direct_members: [], direct_subgroups: [value]} : value;
    return {
        user_ids: [...direct_members],
        group_ids: direct_subgroups.filter(
            (group_id) => state.user_groups[group_id]?.name !== "role:nobody",
        ),
    };
}

// As get_group_setting_widget_value in zulip/zulip's
// web/src/settings_components.ts (Apache-2.0). The lists are sorted,
// so that values with the same members are equal.
export function get_group_setting_value(
    {user_ids, group_ids}: GroupSettingMembers,
    state: GroupsState,
): GroupSettingValue {
    const [group_id] = group_ids;
    if (user_ids.length === 0) {
        if (group_id === undefined) {
            const nobody = get_user_group_from_name("role:nobody", state);
            return nobody?.id ?? {direct_members: [], direct_subgroups: []};
        }
        if (group_ids.length === 1) {
            return group_id;
        }
    }
    return {
        direct_members: user_ids.toSorted((a, b) => a - b),
        direct_subgroups: group_ids.toSorted((a, b) => a - b),
    };
}

// A value in the form that get_group_setting_value gives, to compare
// it with one.
export function normalize_group_setting_value(
    value: GroupSettingValue,
    state: GroupsState,
): GroupSettingValue {
    return get_group_setting_value(get_group_setting_members(value, state), state);
}
