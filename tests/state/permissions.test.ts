import {describe, expect, it} from "vitest";

import {user_has_permission_for_group_setting} from "../../src/state/permissions.ts";
import type {AppState} from "../../src/state/types.ts";
import {ROLE_GUEST} from "../../src/user_roles.ts";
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
