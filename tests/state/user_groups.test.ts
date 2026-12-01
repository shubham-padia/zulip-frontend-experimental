import {describe, expect, it} from "vitest";

import {
    get_recursive_group_members,
    get_user_ids_in_setting_group,
    is_setting_group_empty,
    is_user_in_group,
    is_user_in_setting_group,
} from "../../src/state/user_groups.ts";
import {make_app_state, make_user_group} from "../fixtures/app_state.ts";

// Group 1 holds 2, which holds 3, which holds 1 again: a cycle the
// server does not allow, but which must not hang the client.
const state = make_app_state({
    user_groups: {
        1: make_user_group({id: 1, members: [8], direct_subgroup_ids: [2]}),
        2: make_user_group({id: 2, members: [11], direct_subgroup_ids: [3, 404]}),
        3: make_user_group({id: 3, members: [12, 8], direct_subgroup_ids: [1]}),
        4: make_user_group({id: 4, members: [20]}),
    },
});

describe("user groups", () => {
    it("finds members of subgroups", () => {
        expect(is_user_in_group(1, 12, state)).toBe(true);
        expect(is_user_in_group(2, 8, state)).toBe(true);
        expect(is_user_in_group(4, 8, state)).toBe(false);
        expect(is_user_in_group(404, 8, state)).toBe(false);
        expect(
            [...get_recursive_group_members(state.user_groups[2]!, state)].toSorted(
                (a, b) => a - b,
            ),
        ).toEqual([8, 11, 12]);
    });

    it("reads group-setting values", () => {
        expect(is_user_in_setting_group(4, 20, state)).toBe(true);
        const value = {direct_members: [30], direct_subgroups: [4]};
        expect(is_user_in_setting_group(value, 30, state)).toBe(true);
        expect(is_user_in_setting_group(value, 20, state)).toBe(true);
        expect(is_user_in_setting_group(value, 8, state)).toBe(false);
        expect([...get_user_ids_in_setting_group(value, state)]).toEqual([30, 20]);
        expect([...get_user_ids_in_setting_group(3, state)].toSorted((a, b) => a - b)).toEqual([
            8, 11, 12,
        ]);
        expect([...get_user_ids_in_setting_group(404, state)]).toEqual([]);
    });

    it("finds empty setting groups", () => {
        const empty_state = make_app_state({
            user_groups: {
                5: make_user_group({id: 5, members: [], direct_subgroup_ids: [6]}),
                6: make_user_group({id: 6, members: []}),
            },
        });
        expect(is_setting_group_empty(5, empty_state)).toBe(true);
        expect(
            is_setting_group_empty({direct_members: [], direct_subgroups: [5]}, empty_state),
        ).toBe(true);
        expect(is_setting_group_empty({direct_members: [8], direct_subgroups: []}, state)).toBe(
            false,
        );
        expect(is_setting_group_empty(4, state)).toBe(false);
    });
});
