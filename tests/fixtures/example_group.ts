// Example user groups, like web/tests/lib/example_group.cjs in
// zulip/zulip.

import type {UserGroup} from "../../src/state/types.ts";

// The system groups by the ids the development server gives them.
// Tests that check permissions add the groups they need to
// user_groups.
export const system_group_ids = {
    nobody: 9,
    owners: 10,
    administrators: 11,
    moderators: 12,
    fullmembers: 13,
    members: 14,
    everyone: 15,
    internet: 16,
};

export function make_user_group(fields: Partial<UserGroup> & {id: number}): UserGroup {
    return {
        name: `group ${fields.id}`,
        description: "",
        members: [],
        direct_subgroup_ids: [],
        is_system_group: false,
        creator_id: null,
        date_created: null,
        can_mention_group: system_group_ids.nobody,
        can_manage_group: system_group_ids.nobody,
        can_add_members_group: system_group_ids.nobody,
        can_remove_members_group: system_group_ids.nobody,
        can_join_group: system_group_ids.nobody,
        can_leave_group: system_group_ids.nobody,
        deactivated: false,
        ...fields,
    };
}

// One system group, to spread into user_groups.
export function make_system_group(
    name: keyof typeof system_group_ids,
    fields: Partial<UserGroup> = {},
): Record<number, UserGroup> {
    const id = system_group_ids[name];
    return {
        [id]: make_user_group({id, name: `role:${name}`, is_system_group: true, ...fields}),
    };
}
