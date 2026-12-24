// The roles that a permission setting names, as one choice: each role
// has what the roles below it have, so the lowest one says it all. The
// other groups and people that it names come in addition.

import type {GroupPermissionSettingConfig} from "../api/register.ts";
import {$t} from "../i18n.ts";
import {check_system_user_group_allowed_for_setting} from "../settings/realm_settings_data.ts";
import {get_group_setting_members, get_group_setting_value} from "../state/group_setting_value.ts";
import type {AppState, GroupSettingValue} from "../state/types.ts";
import {get_display_group_name, get_user_group_from_name} from "../state/user_groups.ts";

type GroupsState = Pick<AppState, "user_groups">;

// From the lowest to the highest.
const level_roles = [
    "role:everyone",
    "role:members",
    "role:fullmembers",
    "role:moderators",
    "role:administrators",
    "role:owners",
] as const;

export type LevelRole = (typeof level_roles)[number];

function level_of_group(group_id: number, state: GroupsState): number {
    const name = state.user_groups[group_id]?.name;
    return level_roles.findIndex((role) => role === name);
}

// Undefined for a setting that names no role.
export function lowest_role(value: GroupSettingValue, state: GroupsState): LevelRole | undefined {
    const levels = get_group_setting_members(value, state)
        .group_ids.map((group_id) => level_of_group(group_id, state))
        .filter((level) => level !== -1);
    return level_roles[Math.min(...levels)];
}

export function includes_role(lowest: LevelRole | undefined, role: LevelRole): boolean {
    return lowest !== undefined && level_roles.indexOf(role) >= level_roles.indexOf(lowest);
}

// The setting with another role, or without one, and the same groups
// and people besides.
export function with_lowest_role(
    value: GroupSettingValue,
    role: LevelRole | undefined,
    state: GroupsState,
): GroupSettingValue {
    const {user_ids, group_ids} = get_group_setting_members(value, state);
    const role_group = role === undefined ? undefined : get_user_group_from_name(role, state);
    return get_group_setting_value(
        {
            user_ids,
            group_ids: [
                ...(role_group === undefined ? [] : [role_group.id]),
                ...group_ids.filter((group_id) => level_of_group(group_id, state) === -1),
            ],
        },
        state,
    );
}

export function other_holder_names(
    value: GroupSettingValue,
    state: Pick<AppState, "user_groups" | "users">,
): string[] {
    const {user_ids, group_ids} = get_group_setting_members(value, state);
    return [
        ...group_ids
            .filter((group_id) => level_of_group(group_id, state) === -1)
            .map((group_id) => get_display_group_name(state.user_groups[group_id]?.name ?? "")),
        ...user_ids.map(
            (user_id) => state.users[user_id]?.full_name ?? $t({defaultMessage: "Unknown user"}),
        ),
    ];
}

// The roles to choose from. Where every member is a full member, full
// members are left out, unless a setting names them.
export function roles_to_choose(
    values: readonly GroupSettingValue[],
    state: GroupsState,
    waiting_period_threshold: number,
): LevelRole[] {
    return level_roles.filter(
        (role) =>
            role !== "role:fullmembers" ||
            waiting_period_threshold > 0 ||
            values.some((value) => lowest_role(value, state) === "role:fullmembers"),
    );
}

export function is_role_allowed(
    role: LevelRole | undefined,
    config: GroupPermissionSettingConfig,
): boolean {
    return check_system_user_group_allowed_for_setting(role ?? "role:nobody", config, {
        for_picker: false,
        waiting_period_threshold: 0,
    });
}

// Above a column.
export function role_plural_name(role: LevelRole): string {
    switch (role) {
        case "role:everyone":
            return $t({defaultMessage: "Guests"});
        case "role:members":
            return $t({defaultMessage: "Members"});
        case "role:fullmembers":
            return $t({defaultMessage: "Full members"});
        case "role:moderators":
            return $t({defaultMessage: "Moderators"});
        case "role:administrators":
            return $t({defaultMessage: "Admins"});
    }
    return $t({defaultMessage: "Owners"});
}

export function lowest_role_name(role: LevelRole | undefined): string {
    switch (role) {
        case "role:everyone":
            return $t({defaultMessage: "Everyone"});
        case "role:members":
            return $t({defaultMessage: "Members and up"});
        case "role:fullmembers":
            return $t({defaultMessage: "Full members and up"});
        case "role:moderators":
            return $t({defaultMessage: "Moderators and up"});
        case "role:administrators":
            return $t({defaultMessage: "Admins and up"});
        case "role:owners":
            return $t({defaultMessage: "Owners"});
    }
    return $t({defaultMessage: "Nobody"});
}
