import {expect, it} from "vitest";

import {
    includes_role,
    is_role_allowed,
    lowest_role,
    lowest_role_name,
    other_holder_names,
    role_plural_name,
    roles_to_choose,
    with_lowest_role,
} from "../../src/channels/channel_role_level.ts";
import {get_group_permission_setting_config} from "../../src/state/group_permission_settings.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_system_group, make_user_group, system_group_ids} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";

const {nobody, administrators, moderators, fullmembers, members, everyone} = system_group_ids;

function make_state(): AppState {
    return make_app_state({
        users: {8: make_user({user_id: 8, full_name: "King Hamlet"})},
        user_groups: {
            ...make_system_group("nobody"),
            ...make_system_group("owners"),
            ...make_system_group("administrators"),
            ...make_system_group("moderators"),
            ...make_system_group("fullmembers"),
            ...make_system_group("members"),
            ...make_system_group("everyone"),
            40: make_user_group({id: 40, name: "design"}),
        },
    });
}

it("finds the lowest role of a setting", () => {
    const state = make_state();
    expect(lowest_role(nobody, state)).toBeUndefined();
    expect(lowest_role(administrators, state)).toBe("role:administrators");
    expect(lowest_role({direct_members: [8], direct_subgroups: [40]}, state)).toBeUndefined();
    expect(
        lowest_role({direct_members: [8], direct_subgroups: [administrators, 40, members]}, state),
    ).toBe("role:members");
});

it("includes the roles above the lowest", () => {
    expect(includes_role("role:moderators", "role:members")).toBe(false);
    expect(includes_role("role:moderators", "role:moderators")).toBe(true);
    expect(includes_role("role:moderators", "role:owners")).toBe(true);
    expect(includes_role(undefined, "role:owners")).toBe(false);
});

it("changes the role and keeps the other groups and people", () => {
    const state = make_state();
    expect(with_lowest_role(administrators, "role:members", state)).toBe(members);
    expect(with_lowest_role(administrators, undefined, state)).toEqual(nobody);
    const mixed = {direct_members: [8], direct_subgroups: [administrators, moderators, 40]};
    expect(with_lowest_role(mixed, "role:everyone", state)).toEqual({
        direct_members: [8],
        direct_subgroups: [everyone, 40],
    });
    expect(with_lowest_role(mixed, undefined, state)).toEqual({
        direct_members: [8],
        direct_subgroups: [40],
    });
});

it("names the groups and people besides the role", () => {
    const state = make_state();
    expect(other_holder_names(administrators, state)).toEqual([]);
    expect(
        other_holder_names(
            {direct_members: [8, 99], direct_subgroups: [administrators, 40]},
            state,
        ),
    ).toEqual(["design", "King Hamlet", "Unknown user"]);
});

it("offers full members where they differ from members, or are chosen", () => {
    const state = make_state();
    expect(roles_to_choose([members], state, 0)).toEqual([
        "role:everyone",
        "role:members",
        "role:moderators",
        "role:administrators",
        "role:owners",
    ]);
    expect(roles_to_choose([members], state, 3)).toContain("role:fullmembers");
    expect(roles_to_choose([fullmembers], state, 0)).toContain("role:fullmembers");
});

it("knows which roles a setting may have", () => {
    const state = make_state();
    const subscribe = get_group_permission_setting_config("can_subscribe_group", "stream", state)!;
    expect(is_role_allowed("role:everyone", subscribe)).toBe(false);
    expect(is_role_allowed("role:members", subscribe)).toBe(true);
    expect(is_role_allowed(undefined, subscribe)).toBe(true);
    expect(is_role_allowed(undefined, {...subscribe, allow_nobody_group: false})).toBe(false);
});

it("names the roles", () => {
    const roles = roles_to_choose([], make_state(), 3);
    expect(roles.map((role) => role_plural_name(role))).toEqual([
        "Guests",
        "Members",
        "Full members",
        "Moderators",
        "Admins",
        "Owners",
    ]);
    expect([...roles, undefined].map((role) => lowest_role_name(role))).toEqual([
        "Everyone",
        "Members and up",
        "Full members and up",
        "Moderators and up",
        "Admins and up",
        "Owners",
        "Nobody",
    ]);
});
