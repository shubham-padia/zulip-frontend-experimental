import {describe, expect, it} from "vitest";

import {
    can_add_members_to_user_group,
    can_create_user_groups,
    can_join_user_group,
    can_leave_user_group,
    can_manage_user_group,
    can_remove_members_from_user_group,
} from "../../src/groups/group_permissions.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";

function permission_state(): ReturnType<typeof make_app_state> {
    return make_app_state({
        user_groups: {
            9: make_user_group({id: 9, name: "role:nobody", is_system_group: true}),
            10: make_user_group({id: 10, name: "role:owners", is_system_group: true}),
            15: make_user_group({
                id: 15,
                name: "role:everyone",
                is_system_group: true,
                members: [11],
            }),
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
