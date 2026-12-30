// Who a group setting names, and the changes that the chooser of a
// permission rule makes to it.

import type {GroupPermissionSettingConfig} from "../api/register.ts";
import {$t} from "../i18n.ts";
import {item_key} from "../pills/pill_text.ts";
import type {GroupSettingSuggestionOptions} from "../settings/realm_settings_data.ts";
import {
    get_group_setting_suggestions,
    system_group_names,
} from "../settings/realm_settings_data.ts";
import type {GroupSettingMembers} from "../state/group_setting_value.ts";
import {get_group_setting_members, get_group_setting_value} from "../state/group_setting_value.ts";
import type {AppState, GroupSettingValue, UserGroup} from "../state/types.ts";
import {get_display_group_name, get_user_ids_in_setting_group} from "../state/user_groups.ts";
import type {MemberItem} from "../typeahead/member_ranking.ts";

type PeopleState = Pick<AppState, "users" | "user_groups">;

export type PermissionHolder = {key: string; name: string};

// Nobody is a choice too, which takes the permission from all others.
export type PermissionChoice = MemberItem | {type: "nobody"};

export const NOBODY_KEY = "nobody";

export function choice_key(choice: PermissionChoice): string {
    return choice.type === "nobody" ? NOBODY_KEY : item_key(choice);
}

function role_order(group: UserGroup): number {
    return system_group_names.findIndex((name) => name === group.name);
}

// The roles, from the lowest to the highest, then groups, then people.
function held_choices(value: GroupSettingValue, state: PeopleState): MemberItem[] {
    const {user_ids, group_ids} = get_group_setting_members(value, state);
    const groups = group_ids.flatMap((group_id) => state.user_groups[group_id] ?? []);
    const users = user_ids.flatMap((user_id) => state.users[user_id] ?? []);
    const roles = groups
        .filter((group) => group.is_system_group)
        .toSorted((a, b) => role_order(a) - role_order(b));
    const other_groups = groups.filter((group) => !group.is_system_group);
    return [
        ...[...roles, ...other_groups].map((group) => ({type: "user_group" as const, group})),
        ...users.map((user) => ({type: "user" as const, user})),
    ];
}

export function choice_name(choice: MemberItem): string {
    return choice.type === "user"
        ? choice.user.full_name
        : get_display_group_name(choice.group.name);
}

export function permission_holders(
    value: GroupSettingValue,
    state: PeopleState,
): PermissionHolder[] {
    const {user_ids} = get_group_setting_members(value, state);
    return [
        ...held_choices(value, state).map((choice) => ({
            key: choice_key(choice),
            name: choice_name(choice),
        })),
        ...user_ids
            .filter((user_id) => state.users[user_id] === undefined)
            .map((user_id) => ({
                key: `user:${user_id}`,
                name: $t({defaultMessage: "Unknown user"}),
            })),
    ];
}

// How many people have a permission, counting nobody twice, and no bots.
export function count_people(value: GroupSettingValue, state: PeopleState): number {
    let count = 0;
    for (const user_id of get_user_ids_in_setting_group(value, state)) {
        const user = state.users[user_id];
        if (user?.is_active === true && !user.is_bot) {
            count += 1;
        }
    }
    return count;
}

export function count_choice(choice: PermissionChoice, state: PeopleState): number | undefined {
    return choice.type === "user_group" ? count_people(choice.group.id, state) : undefined;
}

// What the chooser lists. While nothing is typed, the roles come first,
// then who has the permission already, and then others.
export function permission_choices(
    query: string,
    options: GroupSettingSuggestionOptions & {value: GroupSettingValue},
): PermissionChoice[] {
    const {value, config, state} = options;
    const nobody_name = get_display_group_name("role:nobody").toLowerCase();
    const typed = query.trim().toLowerCase();
    const suggestions = get_group_setting_suggestions(query, options);
    if (typed !== "") {
        if (!config.allow_nobody_group || !nobody_name.startsWith(typed)) {
            return suggestions;
        }
        // "No" may start someone's name, and Enter takes the first.
        return typed === nobody_name
            ? [{type: "nobody"}, ...suggestions]
            : [...suggestions, {type: "nobody"}];
    }
    const listed = new Set<string>();
    const choices = [...held_choices(value, state), ...suggestions].filter((choice) => {
        const key = choice_key(choice);
        if (listed.has(key)) {
            return false;
        }
        listed.add(key);
        return true;
    });
    const is_role = (choice: MemberItem): choice is MemberItem & {type: "user_group"} =>
        choice.type === "user_group" && choice.group.is_system_group;
    return [
        ...choices
            .filter((choice) => is_role(choice))
            .toSorted((a, b) => role_order(a.group) - role_order(b.group)),
        ...(config.allow_nobody_group ? [{type: "nobody" as const}] : []),
        ...choices.filter((choice) => !is_role(choice)),
    ];
}

export function is_chosen(
    choice: PermissionChoice,
    {user_ids, group_ids}: GroupSettingMembers,
): boolean {
    if (choice.type === "nobody") {
        return user_ids.length + group_ids.length === 0;
    }
    return choice.type === "user"
        ? user_ids.includes(choice.user.user_id)
        : group_ids.includes(choice.group.id);
}

// Whether a choice is all that the setting names, and must name.
export function is_needed(
    choice: PermissionChoice,
    members: GroupSettingMembers,
    config: GroupPermissionSettingConfig,
): boolean {
    return (
        !config.allow_nobody_group &&
        is_chosen(choice, members) &&
        members.user_ids.length + members.group_ids.length === 1
    );
}

// The setting after a click on a choice. A role takes the place of
// another, since each has what the roles below it have. Groups and
// people come in addition.
export function toggle_choice(
    value: GroupSettingValue,
    choice: PermissionChoice,
    state: PeopleState,
): GroupSettingValue {
    if (choice.type === "nobody") {
        return get_group_setting_value({user_ids: [], group_ids: []}, state);
    }
    const members = get_group_setting_members(value, state);
    const was_chosen = is_chosen(choice, members);
    if (choice.type === "user") {
        const others = members.user_ids.filter((user_id) => user_id !== choice.user.user_id);
        return get_group_setting_value(
            {
                ...members,
                user_ids: was_chosen ? others : [...others, choice.user.user_id],
            },
            state,
        );
    }
    const others = members.group_ids.filter(
        (group_id) =>
            group_id !== choice.group.id &&
            (was_chosen ||
                !choice.group.is_system_group ||
                state.user_groups[group_id]?.is_system_group !== true),
    );
    return get_group_setting_value(
        {...members, group_ids: was_chosen ? others : [...others, choice.group.id]},
        state,
    );
}
