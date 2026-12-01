import {describe, expect, it} from "vitest";

import {
    group_setting_from_pills,
    group_setting_suggestions,
    pill_of_suggestion,
    pills_from_group_setting,
    subscriber_suggestions,
    user_ids_of_pills,
} from "../../src/settings/group_pills.ts";
import {make_app_state, make_user, make_user_group} from "../fixtures/app_state.ts";

function make_state(): ReturnType<typeof make_app_state> {
    return make_app_state({
        users: {
            8: make_user({user_id: 8, full_name: "King Hamlet"}),
            11: make_user({user_id: 11, full_name: "Iago"}),
            12: make_user({user_id: 12, full_name: "Othello", is_active: false}),
        },
        user_groups: {
            9: make_user_group({id: 9, name: "role:nobody", is_system_group: true}),
            11: make_user_group({
                id: 11,
                name: "role:administrators",
                is_system_group: true,
                members: [11],
            }),
            14: make_user_group({
                id: 14,
                name: "role:members",
                is_system_group: true,
                members: [8, 12],
                direct_subgroup_ids: [11],
            }),
            15: make_user_group({
                id: 15,
                name: "role:everyone",
                is_system_group: true,
                direct_subgroup_ids: [14],
            }),
            16: make_user_group({id: 16, name: "role:internet", is_system_group: true}),
            30: make_user_group({id: 30, name: "hamletcharacters", members: [8]}),
            31: make_user_group({id: 31, name: "gone", deactivated: true}),
        },
    });
}

describe("group setting pills", () => {
    it("shows a group setting as pills, and nobody as none", () => {
        const state = make_state();
        expect(pills_from_group_setting(9, state)).toEqual([]);
        expect(pills_from_group_setting(11, state)).toEqual([{type: "user_group", group_id: 11}]);
        expect(
            pills_from_group_setting({direct_members: [8], direct_subgroups: [30]}, state),
        ).toEqual([
            {type: "user_group", group_id: 30},
            {type: "user", user_id: 8},
        ]);
    });

    it("makes a group setting of pills", () => {
        const state = make_state();
        expect(group_setting_from_pills([], state)).toBe(9);
        expect(group_setting_from_pills([{type: "user_group", group_id: 11}], state)).toBe(11);
        expect(
            group_setting_from_pills(
                [
                    {type: "user", user_id: 8},
                    {type: "user_group", group_id: 30},
                ],
                state,
            ),
        ).toEqual({direct_members: [8], direct_subgroups: [30]});
        expect(group_setting_from_pills([], make_app_state())).toEqual({
            direct_members: [],
            direct_subgroups: [],
        });
    });

    it("offers the groups the setting allows, then users", () => {
        const state = make_state();
        const names = (items: ReturnType<typeof group_setting_suggestions>): string[] =>
            items.map((item) => (item.type === "user" ? item.user.full_name : item.group.name));
        expect(
            names(
                group_setting_suggestions("", state, {
                    pills: [{type: "user_group", group_id: 11}],
                    allow_everyone_group: false,
                    allow_internet_group: false,
                }),
            ),
        ).toEqual(["role:members", "hamletcharacters", "Iago", "King Hamlet"]);
        expect(
            names(
                group_setting_suggestions("", state, {
                    pills: [{type: "user", user_id: 8}],
                    allow_everyone_group: true,
                    allow_internet_group: true,
                }),
            ),
        ).toEqual([
            "role:internet",
            "role:everyone",
            "role:members",
            "role:administrators",
            "hamletcharacters",
            "Iago",
        ]);
        expect(
            names(
                group_setting_suggestions("admin", state, {
                    pills: [],
                    allow_everyone_group: false,
                    allow_internet_group: false,
                }),
            ),
        ).toEqual(["role:administrators"]);
        expect(
            names(
                group_setting_suggestions(" ham", state, {
                    pills: [],
                    allow_everyone_group: false,
                    allow_internet_group: false,
                }),
            ),
        ).toEqual(["hamletcharacters", "King Hamlet"]);
    });

    it("offers users who are not subscribed, and groups", () => {
        const state = make_state();
        const items = subscriber_suggestions("", state, {
            pills: [],
            subscriber_ids: new Set([11]),
        });
        expect(items.map((item) => pill_of_suggestion(item))).toEqual([
            {type: "user_group", group_id: 15},
            {type: "user_group", group_id: 14},
            {type: "user_group", group_id: 11},
            {type: "user_group", group_id: 30},
            {type: "user", user_id: 8},
        ]);
    });

    it("expands groups into their active members", () => {
        const state = make_state();
        expect(
            user_ids_of_pills(
                [
                    {type: "user", user_id: 11},
                    {type: "user_group", group_id: 15},
                    {type: "user_group", group_id: 99},
                ],
                state,
            ),
        ).toEqual([11, 8]);
    });
});
