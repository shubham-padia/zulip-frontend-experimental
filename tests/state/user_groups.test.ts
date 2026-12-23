import {describe, expect, it} from "vitest";

import {
    get_all_realm_user_groups,
    get_recursive_group_members,
    get_user_ids_in_setting_group,
    is_group_larger_than,
    is_setting_group_empty,
    is_user_group_mention_disallowed,
    is_user_in_group,
    is_user_in_setting_group,
} from "../../src/state/user_groups.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user_group} from "../fixtures/example_group.ts";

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

    it("lists the groups the web app lists", () => {
        const groups = {
            1: make_user_group({id: 1, name: "role:internet", is_system_group: true}),
            2: make_user_group({id: 2, name: "role:fullmembers", is_system_group: true}),
            3: make_user_group({id: 3, name: "role:members", is_system_group: true}),
            4: make_user_group({id: 4, name: "support", deactivated: true}),
            5: make_user_group({id: 5, name: "design"}),
        };
        const ids = (waiting_period: number): number[] =>
            get_all_realm_user_groups(
                make_app_state({
                    user_groups: groups,
                    realm: {
                        ...make_app_state().realm,
                        realm_waiting_period_threshold: waiting_period,
                    },
                }),
            ).map((group) => group.id);
        expect(ids(0)).toEqual([3, 5]);
        expect(ids(3)).toEqual([2, 3, 5]);
    });

    it("finds group mentions the server would reject", () => {
        const mention_state = make_app_state({
            current_user_id: 8,
            user_groups: {
                1: make_user_group({id: 1, name: "Support", can_mention_group: 2}),
                2: make_user_group({id: 2, name: "mentioners", members: [8]}),
                3: make_user_group({id: 3, name: "leadership", can_mention_group: 4}),
                4: make_user_group({id: 4, name: "role:nobody", is_system_group: true}),
                5: make_user_group({
                    id: 5,
                    name: "old",
                    can_mention_group: 4,
                    deactivated: true,
                }),
            },
        });
        expect(is_user_group_mention_disallowed("support", mention_state)).toBe(false);
        expect(is_user_group_mention_disallowed("Leadership", mention_state)).toBe(true);
        expect(is_user_group_mention_disallowed("old", mention_state)).toBe(false);
        expect(is_user_group_mention_disallowed("nonexistent", mention_state)).toBe(false);
    });

    it("counts each member of a group and its subgroups once", () => {
        // Group 1 and those under it hold 8, 11 and 12.
        const group = state.user_groups[1]!;
        expect(is_group_larger_than(group, 0, state)).toBe(true);
        expect(is_group_larger_than(group, 2, state)).toBe(true);
        expect(is_group_larger_than(group, 3, state)).toBe(false);
    });
});
