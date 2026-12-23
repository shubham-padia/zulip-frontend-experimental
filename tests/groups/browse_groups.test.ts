import {describe, expect, it} from "vitest";

import {
    associated_subgroup_names,
    default_setting_value,
    filter_groups,
    replace_group_with_members,
    same_setting_value,
    selection_from_setting_value,
    setting_value_from_selection,
} from "../../src/groups/browse_groups.ts";
import {check_group_can_be_subgroup, get_potential_subgroups} from "../../src/state/user_groups.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_system_group, make_user_group} from "../fixtures/example_group.ts";

function groups_state(): ReturnType<typeof make_app_state> {
    return make_app_state({
        user_groups: {
            ...make_system_group("nobody"),
            ...make_system_group("everyone"),
            ...make_system_group("internet"),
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
        expect(check_group_can_be_subgroup(b, a, state)).toBe(false);
        expect(check_group_can_be_subgroup(a, b, state)).toBe(false);
        expect(check_group_can_be_subgroup(a, a, state)).toBe(false);
        expect(check_group_can_be_subgroup(c, a, state)).toBe(false);
        expect(check_group_can_be_subgroup(state.user_groups[15]!, a, state)).toBe(true);
        expect(get_potential_subgroups(a, state)).toEqual([
            state.user_groups[9],
            state.user_groups[15],
        ]);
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
});

describe("associated_subgroup_names", () => {
    it("names every subgroup the user is in, however deep", () => {
        const group = make_user_group({id: 40, name: "company", direct_subgroup_ids: [41, 43]});
        const state = make_app_state({
            current_user_id: 8,
            user_groups: {
                40: group,
                41: make_user_group({
                    id: 41,
                    name: "design",
                    members: [8],
                    direct_subgroup_ids: [42],
                }),
                42: make_user_group({id: 42, name: "icons", members: [8]}),
                43: make_user_group({id: 43, name: "sales", members: [11]}),
            },
        });
        expect(associated_subgroup_names(group, state)).toBe("design & icons");
    });
});

describe("replace_group_with_members", () => {
    it("puts a group's own members and groups in its place", () => {
        const state = groups_state();
        state.user_groups[30]!.members = [8, 11];
        const selection = {user_ids: [11], group_ids: [30, 32]};
        expect(replace_group_with_members(state, selection, 30)).toEqual({
            user_ids: [11, 8],
            group_ids: [32, 31],
        });
        expect(replace_group_with_members(state, selection, 99)).toBe(selection);
    });
});
