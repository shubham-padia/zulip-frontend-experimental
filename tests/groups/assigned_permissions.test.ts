import {describe, expect, it} from "vitest";

import {get_assigned_realm_permissions} from "../../src/groups/assigned_permissions.ts";
import type {GroupSettingValue} from "../../src/state/types.ts";
import {ROLE_ADMINISTRATOR, ROLE_MEMBER} from "../../src/user_roles.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";

// Cases of get_assigned_group_permission_object in web/tests/
// user_groups.test.cjs in zulip/zulip, with its groups: everyone
// contains the moderators, who contain the administrators, and the
// students.
describe("the permissions a group has, as in Zulip's tests", () => {
    const [admins, moderators, all, students] = [1, 2, 3, 4];

    // Why the user cannot take the permission to create bots from the
    // group: "removable" if they can, undefined if it has none.
    function reason(
        value: GroupSettingValue,
        group_id: number,
        role = ROLE_ADMINISTRATOR,
    ): string | undefined {
        const state = make_app_state({
            users: {11: make_user({user_id: 11, role})},
            user_groups: {
                [admins]: make_user_group({id: admins, name: "Administrators"}),
                [moderators]: make_user_group({
                    id: moderators,
                    name: "Moderators",
                    direct_subgroup_ids: [admins],
                }),
                [all]: make_user_group({
                    id: all,
                    name: "Everyone",
                    direct_subgroup_ids: [moderators, students],
                }),
                [students]: make_user_group({id: students, name: "Students"}),
            },
            settings_data: {realm_can_create_bots_group: value},
        });
        const permission = get_assigned_realm_permissions(state, state.user_groups[group_id]!)
            .flatMap(({permissions}) => permissions)
            .find(({setting}) => setting === "can_create_bots_group");
        if (permission === undefined) {
            return undefined;
        }
        const {kept_because} = permission;
        return kept_because?.type === "inherited"
            ? `inherited from ${kept_because.supergroup.name}`
            : (kept_because?.type ?? "removable");
    }

    const reasons = (value: GroupSettingValue, role?: number): (string | undefined)[] =>
        [admins, moderators, all, students].map((group_id) => reason(value, group_id, role));

    it("names the group a permission is inherited from", () => {
        expect(reasons(moderators)).toEqual([
            "inherited from Moderators",
            "removable",
            undefined,
            undefined,
        ]);
        expect(reasons({direct_members: [2], direct_subgroups: [moderators, students]})).toEqual([
            "inherited from Moderators",
            "removable",
            undefined,
            "removable",
        ]);
        expect(reasons({direct_members: [2], direct_subgroups: [all]})).toEqual([
            "inherited from Everyone",
            "inherited from Everyone",
            "removable",
            "inherited from Everyone",
        ]);
    });

    it("only says so to those who may not change the setting", () => {
        expect(reasons(moderators, ROLE_MEMBER)).toEqual([
            "not_allowed",
            "not_allowed",
            undefined,
            undefined,
        ]);
        expect(
            reasons({direct_members: [2], direct_subgroups: [moderators, students]}, ROLE_MEMBER),
        ).toEqual(["not_allowed", "not_allowed", undefined, "not_allowed"]);
    });
});
