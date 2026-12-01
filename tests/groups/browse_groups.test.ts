import {describe, expect, it} from "vitest";

import {
    can_be_subgroup,
    default_setting_value,
    filter_groups,
    get_member_users,
    same_setting_value,
    selection_from_setting_value,
    setting_value_from_selection,
} from "../../src/groups/browse_groups.ts";
import {make_app_state, make_user_group} from "../fixtures/app_state.ts";

function groups_state(): ReturnType<typeof make_app_state> {
    return make_app_state({
        user_groups: {
            9: make_user_group({id: 9, name: "role:nobody", is_system_group: true}),
            15: make_user_group({id: 15, name: "role:everyone", is_system_group: true}),
            16: make_user_group({id: 16, name: "role:internet", is_system_group: true}),
            30: make_user_group({id: 30, name: "a", direct_subgroup_ids: [31]}),
            31: make_user_group({id: 31, name: "b", description: "Second"}),
            32: make_user_group({id: 32, name: "c", deactivated: true}),
        },
    });
}

describe("browse_groups", () => {
    it("filters by name, description and whether groups are active", () => {
        const state = groups_state();
        const groups = [state.user_groups[30]!, state.user_groups[31]!, state.user_groups[32]!];
        expect(filter_groups(groups, {filter: "", visibility: "active"})).toEqual(
            groups.slice(0, 2),
        );
        expect(filter_groups(groups, {filter: "", visibility: "deactivated"})).toEqual([groups[2]]);
        expect(filter_groups(groups, {filter: "SECOND", visibility: "all"})).toEqual([groups[1]]);
        // With one kind of group, the visibility does not matter.
        expect(filter_groups(groups.slice(0, 2), {filter: "", visibility: "deactivated"})).toEqual(
            groups.slice(0, 2),
        );
    });

    it("offers only subgroups that make no cycle", () => {
        const state = groups_state();
        const [a, b, c] = [state.user_groups[30]!, state.user_groups[31]!, state.user_groups[32]!];
        expect(can_be_subgroup(state, b, a)).toBe(false);
        expect(can_be_subgroup(state, a, b)).toBe(false);
        expect(can_be_subgroup(state, a, a)).toBe(false);
        expect(can_be_subgroup(state, c, a)).toBe(false);
        expect(can_be_subgroup(state, state.user_groups[16]!, a)).toBe(false);
        expect(can_be_subgroup(state, state.user_groups[15]!, a)).toBe(true);
        expect(can_be_subgroup(state, a, undefined)).toBe(true);
    });

    it("converts between setting values and pills", () => {
        const state = groups_state();
        expect(selection_from_setting_value(state, 9)).toEqual({user_ids: [], group_ids: []});
        expect(selection_from_setting_value(state, 15)).toEqual({user_ids: [], group_ids: [15]});
        expect(
            selection_from_setting_value(state, {direct_members: [8], direct_subgroups: [30]}),
        ).toEqual({user_ids: [8], group_ids: [30]});
        expect(setting_value_from_selection(state, {user_ids: [], group_ids: []})).toBe(9);
        expect(setting_value_from_selection(state, {user_ids: [], group_ids: [15]})).toBe(15);
        expect(setting_value_from_selection(state, {user_ids: [8], group_ids: []})).toEqual({
            direct_members: [8],
            direct_subgroups: [],
        });
        expect(same_setting_value(15, 15)).toBe(true);
        expect(same_setting_value(15, {direct_members: [], direct_subgroups: [15]})).toBe(false);
        expect(
            same_setting_value(
                {direct_members: [8, 11], direct_subgroups: []},
                {direct_members: [11, 8], direct_subgroups: []},
            ),
        ).toBe(true);
        expect(
            same_setting_value(
                {direct_members: [8], direct_subgroups: []},
                {direct_members: [8], direct_subgroups: [30]},
            ),
        ).toBe(false);
        expect(default_setting_value(state, "group_creator")).toEqual({
            direct_members: [11],
            direct_subgroups: [],
        });
        expect(default_setting_value(state, "role:everyone")).toBe(15);
    });

    it("sorts members by name, unknown users last", () => {
        const state = groups_state();
        const group = make_user_group({id: 40, members: [99, 12, 8, 11]});
        expect(get_member_users(state, group).map(({user_id}) => user_id)).toEqual([11, 8, 12, 99]);
    });
});
