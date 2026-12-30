import {describe, expect, it} from "vitest";

import {
    can_add_members_to_user_group,
    can_create_user_groups,
    can_join_user_group,
    can_leave_user_group,
    can_manage_user_group,
    can_remove_members_from_user_group,
    get_group_manager_ids,
} from "../../src/groups/group_permissions.ts";
import type {UserGroup} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_system_group, make_user_group, system_group_ids} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";

function permission_state(): ReturnType<typeof make_app_state> {
    return make_app_state({
        user_groups: {
            ...make_system_group("nobody"),
            ...make_system_group("owners"),
            ...make_system_group("everyone", {members: [11]}),
        },
    });
}

describe("group permissions", () => {
    it("follows the group's settings, then the broader ones", () => {
        const state = permission_state();
        state.realm.realm_can_manage_all_groups = 10;
        const group = make_user_group({id: 30});
        expect(can_manage_user_group(state, group)).toBe(false);
        expect(can_add_members_to_user_group(state, group)).toBe(false);
        expect(can_remove_members_from_user_group(state, group)).toBe(false);
        expect(can_join_user_group(state, group)).toBe(false);
        expect(can_leave_user_group(state, group)).toBe(false);

        group.can_join_group = 15;
        group.can_leave_group = 15;
        expect(can_join_user_group(state, group)).toBe(true);
        expect(can_leave_user_group(state, group)).toBe(true);
        group.can_join_group = 9;
        group.can_leave_group = 9;
        group.can_add_members_group = {direct_members: [11], direct_subgroups: []};
        expect(can_join_user_group(state, group)).toBe(true);
        group.can_remove_members_group = 15;
        expect(can_leave_user_group(state, group)).toBe(true);

        // Managing all groups covers every other permission.
        const other = make_user_group({id: 31});
        state.realm.realm_can_manage_all_groups = 15;
        expect(can_manage_user_group(state, other)).toBe(true);
        expect(can_join_user_group(state, other)).toBe(true);
        expect(can_leave_user_group(state, other)).toBe(true);
    });

    it("lists everyone who may administer a group", () => {
        const state = permission_state();
        state.users[12] = make_user({user_id: 12, is_guest: true});
        state.user_groups[system_group_ids.owners]!.members = [8];
        state.realm.realm_can_manage_all_groups = system_group_ids.owners;
        const group = make_user_group({
            id: 30,
            can_manage_group: {direct_members: [11, 12], direct_subgroups: []},
        });
        expect([...get_group_manager_ids(state, group)]).toEqual([11, 8]);
        const role = state.user_groups[system_group_ids.everyone]!;
        expect(get_group_manager_ids(state, role).size).toBe(0);
    });

    it("keeps guests out of settings that do not allow everyone", () => {
        const state = permission_state();
        state.users[11] = make_user({user_id: 11, is_guest: true});
        state.realm.realm_can_create_groups = 15;
        expect(can_create_user_groups(state)).toBe(false);
        const group = make_user_group({id: 30, can_join_group: 15, can_leave_group: 15});
        expect(can_join_user_group(state, group)).toBe(false);
        expect(can_leave_user_group(state, group)).toBe(true);
    });
});

// Cases of web/tests/settings_data.test.cjs in zulip/zulip.
describe("group permissions, as in Zulip's tests", () => {
    // An administrator, a moderator, two members and the student who
    // may manage the group of students.
    const [admin, moderator, member, manager, outsider] = [1, 2, 3, 4, 5];
    const settings = [
        ["can_join_group", can_join_user_group],
        ["can_leave_group", can_leave_user_group],
        ["can_add_members_group", can_add_members_to_user_group],
        ["can_remove_members_group", can_remove_members_from_user_group],
    ] as const;

    function allowed(
        permission: (state: ReturnType<typeof make_app_state>, group: UserGroup) => boolean,
        fields: Partial<UserGroup>,
        can_manage_all_groups: number = system_group_ids.nobody,
    ): number[] {
        const students = make_user_group({
            id: 30,
            name: "students",
            members: [admin, moderator],
            can_manage_group: {
                direct_members: [manager],
                direct_subgroups: [system_group_ids.administrators],
            },
            ...fields,
        });
        return [admin, moderator, member, manager, outsider].filter((user_id) => {
            const state = make_app_state({
                current_user_id: user_id,
                users: {[user_id]: make_user({user_id})},
                user_groups: {
                    30: students,
                    ...make_system_group("nobody"),
                    ...make_system_group("administrators", {members: [admin]}),
                    ...make_system_group("moderators", {
                        members: [moderator],
                        direct_subgroup_ids: [system_group_ids.administrators],
                    }),
                    ...make_system_group("members", {
                        members: [member, manager, outsider],
                        direct_subgroup_ids: [system_group_ids.moderators],
                    }),
                },
            });
            state.realm.realm_can_manage_all_groups = can_manage_all_groups;
            return permission(state, students);
        });
    }

    it("lets managers of the group or of all groups manage it", () => {
        const {administrators, moderators, members} = system_group_ids;
        expect(allowed(can_manage_user_group, {}, administrators)).toEqual([admin, manager]);
        expect(allowed(can_manage_user_group, {}, moderators)).toEqual([admin, moderator, manager]);
        expect(allowed(can_manage_user_group, {can_manage_group: members})).toHaveLength(5);
    });

    it.each(settings)("lets those %s allows, and all managers", (setting, permission) => {
        const {administrators, moderators} = system_group_ids;
        expect(allowed(permission, {})).toEqual([admin, manager]);
        expect(allowed(permission, {[setting]: moderators})).toEqual([admin, moderator, manager]);
        const outsider_and_administrators = {
            direct_members: [outsider],
            direct_subgroups: [administrators],
        };
        expect(allowed(permission, {[setting]: outsider_and_administrators})).toEqual([
            admin,
            manager,
            outsider,
        ]);
        expect(allowed(permission, {}, moderators)).toEqual([admin, moderator, manager]);
        // Of a deactivated group too.
        expect(allowed(permission, {deactivated: true}, moderators)).toContain(moderator);
    });

    it("lets those join who may add, and those leave who may remove", () => {
        const only_outsider = {direct_members: [outsider], direct_subgroups: []};
        const nobody = {can_manage_group: system_group_ids.nobody};
        expect(
            allowed(can_join_user_group, {...nobody, can_add_members_group: only_outsider}),
        ).toEqual([outsider]);
        expect(
            allowed(can_leave_user_group, {...nobody, can_remove_members_group: only_outsider}),
        ).toEqual([outsider]);
        expect(
            allowed(can_join_user_group, {...nobody, can_remove_members_group: only_outsider}),
        ).toEqual([]);
    });
});
