import {describe, expect, it} from "vitest";

import {
    assignable_roles,
    can_change_role,
    user_has_permission_for_group_setting,
} from "../../src/state/permissions.ts";
import type {AppState} from "../../src/state/types.ts";
import {ROLE_ADMINISTRATOR, ROLE_GUEST, ROLE_MEMBER, ROLE_OWNER} from "../../src/user_roles.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";

const MEMBER = 1;
const GUEST = 2;
const MEMBERS = 10;
const EVERYONE = 11;
const INTERNET = 12;

// An organization whose server lets a setting be open to everyone, or
// to the internet too.
function state_allowing(allowed: {everyone: boolean; internet: boolean}): AppState {
    const base = make_app_state();
    return make_app_state({
        current_user_id: MEMBER,
        users: {
            [MEMBER]: make_user({user_id: MEMBER}),
            [GUEST]: make_user({user_id: GUEST, role: ROLE_GUEST, is_guest: true}),
        },
        user_groups: {
            [MEMBERS]: make_user_group({id: MEMBERS, name: "role:members", members: [MEMBER]}),
            [EVERYONE]: make_user_group({
                id: EVERYONE,
                name: "role:everyone",
                members: [GUEST],
                direct_subgroup_ids: [MEMBERS],
            }),
            [INTERNET]: make_user_group({
                id: INTERNET,
                name: "role:internet",
                direct_subgroup_ids: [EVERYONE],
            }),
        },
        realm: {
            ...base.realm,
            server_supported_permission_settings: {
                ...base.realm.server_supported_permission_settings,
                realm: {
                    can_create_public_channel_group: {
                        require_system_group: false,
                        allow_internet_group: allowed.internet,
                        allow_nobody_group: true,
                        allow_everyone_group: allowed.everyone,
                        allowed_system_groups: [],
                        default_group_name: "role:members",
                    },
                },
            },
        },
    });
}

function has_permission(state: AppState, group_id: number, user_id?: number): boolean {
    return user_has_permission_for_group_setting(
        group_id,
        "can_create_public_channel_group",
        "realm",
        state,
        user_id,
    );
}

describe("user_has_permission_for_group_setting", () => {
    it("asks for the current user unless told who", () => {
        const state = state_allowing({everyone: true, internet: false});
        expect(has_permission(state, MEMBERS)).toBe(true);
        expect(has_permission(state, MEMBERS, GUEST)).toBe(false);
        expect(has_permission(state, EVERYONE, GUEST)).toBe(true);
    });

    it("leaves guests out where the setting does not allow everyone", () => {
        const state = state_allowing({everyone: false, internet: false});
        expect(has_permission(state, EVERYONE)).toBe(true);
        expect(has_permission(state, EVERYONE, GUEST)).toBe(false);
    });

    it("lets anyone in where the setting allows the internet", () => {
        const state = state_allowing({everyone: true, internet: true});
        const visitor = 404;
        expect(has_permission(state, INTERNET, visitor)).toBe(true);
        expect(has_permission(state, MEMBERS, visitor)).toBe(false);
        expect(has_permission(state, INTERNET)).toBe(true);
        expect(has_permission(state, MEMBERS)).toBe(true);
    });
});

describe("changing roles", () => {
    const ADMINISTRATOR = 3;
    const OWNER = 4;
    const OTHER_OWNER = 5;

    function state_as(current_user_id: number, has_other_owner = true): AppState {
        const people = [
            make_user({user_id: MEMBER}),
            make_user({user_id: ADMINISTRATOR, role: ROLE_ADMINISTRATOR}),
            make_user({user_id: OWNER, role: ROLE_OWNER}),
            make_user({user_id: OTHER_OWNER, role: ROLE_OWNER, is_active: has_other_owner}),
        ];
        return make_app_state({
            current_user_id,
            users: Object.fromEntries(people.map((user) => [user.user_id, user])),
        });
    }

    function changeable(state: AppState): number[] {
        return Object.values(state.users)
            .filter((user) => can_change_role(state, user))
            .map((user) => user.user_id);
    }

    it("is for administrators, and for owners alone with an owner", () => {
        expect(changeable(state_as(MEMBER))).toEqual([]);
        expect(changeable(state_as(ADMINISTRATOR))).toEqual([MEMBER, ADMINISTRATOR]);
        expect(changeable(state_as(OWNER))).toEqual([MEMBER, ADMINISTRATOR, OWNER, OTHER_OWNER]);
    });

    it("leaves the only owner theirs", () => {
        expect(changeable(state_as(OWNER, false))).not.toContain(OWNER);
    });

    it("lets only owners make owners", () => {
        expect(assignable_roles(state_as(ADMINISTRATOR), ROLE_MEMBER)).not.toContain(ROLE_OWNER);
        expect(assignable_roles(state_as(OWNER), ROLE_MEMBER)).toContain(ROLE_OWNER);
        // Someone who is one keeps it among the choices.
        expect(assignable_roles(state_as(ADMINISTRATOR), ROLE_OWNER)).toContain(ROLE_OWNER);
    });
});
