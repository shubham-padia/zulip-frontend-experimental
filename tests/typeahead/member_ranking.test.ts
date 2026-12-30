import {describe, expect, it} from "vitest";

import type {MemberItem} from "../../src/typeahead/member_ranking.ts";
import {
    compare_added_members,
    compare_permission_holders,
    rank_members,
} from "../../src/typeahead/member_ranking.ts";
import type {GroupItem, UserItem} from "../../src/typeahead/people_ranking.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";

const user = (full_name: string, is_bot = false): MemberItem => ({
    type: "user",
    user: make_user({user_id: 1, full_name, is_bot}),
});
const group = (name: string): MemberItem => ({
    type: "user_group",
    group: make_user_group({id: 1, name, is_system_group: name.startsWith("role:")}),
});
const items = [
    user("Iago"),
    user("A bot", true),
    group("role:owners"),
    group("staff"),
    user("Cordelia"),
    group("role:members"),
    group("admins"),
];
const names = (sorted: MemberItem[]): string[] =>
    sorted.map((item) => (item.type === "user" ? item.user.full_name : item.group.name));

it("puts roles first and bots last for who has a permission", () => {
    expect(names(items.toSorted((a, b) => compare_permission_holders(a, b)))).toEqual([
        "role:members",
        "role:owners",
        "admins",
        "staff",
        "Cordelia",
        "Iago",
        "A bot",
    ]);
});

it("puts groups before people, and roles last, for whom to add", () => {
    expect(names(items.toSorted((a, b) => compare_added_members(a, b, false)))).toEqual([
        "admins",
        "staff",
        "A bot",
        "Cordelia",
        "Iago",
        "role:members",
        "role:owners",
    ]);
    expect(names(items.toSorted((a, b) => compare_added_members(a, b, true)))[0]).toBe(
        "role:members",
    );
});

// Cases of web/tests/typeahead_helper.test.cjs in zulip/zulip, with
// its people and groups.
describe("rank_members, as in Zulip's tests", () => {
    const users = ["A Zulip user", "Bob 1", "Bob 2", "Bob 3", "Zman"].map(
        (full_name, index): UserItem => ({
            type: "user",
            user: make_user({
                user_id: index + 2,
                full_name,
                email: `${full_name.toLowerCase().replaceAll(" ", "_")}@zulip.net`,
            }),
        }),
    );
    // Bob 2 is a member of the group whose permission is chosen.
    const second_bob_group = make_user_group({id: 3, name: "bob 2 group", members: [4]});
    const groups = [
        make_user_group({id: 1, name: "Bob system group", is_system_group: true}),
        make_user_group({id: 2, name: "Bob group"}),
        second_bob_group,
        make_user_group({id: 4, name: "Admins of zulip"}),
        make_user_group({id: 5, name: "role:members", is_system_group: true}),
        make_user_group({id: 6, name: "role:everyone", is_system_group: true}),
    ].map((member_group): GroupItem => ({type: "user_group", group: member_group}));

    it.each([
        [
            "Bo",
            [
                "Bob system group",
                "Bob group",
                "bob 2 group",
                "Bob 2",
                "Bob 1",
                "Bob 3",
                "role:everyone",
                "role:members",
                "Admins of zulip",
                "A Zulip user",
                "Zman",
            ],
        ],
        [
            "Z",
            [
                "Zman",
                "Admins of zulip",
                "A Zulip user",
                "Bob system group",
                "role:everyone",
                "role:members",
                "Bob group",
                "bob 2 group",
                "Bob 2",
                "Bob 1",
                "Bob 3",
            ],
        ],
        [
            "me",
            [
                "role:members",
                "Bob system group",
                "role:everyone",
                "Admins of zulip",
                "Bob group",
                "bob 2 group",
                "Bob 2",
                "A Zulip user",
                "Bob 1",
                "Bob 3",
                "Zman",
            ],
        ],
    ])("suggests who has a permission of a group for %j", (query, expected) => {
        const compare = (a: MemberItem, b: MemberItem): number =>
            compare_permission_holders(a, b, new Set(second_bob_group.members));
        expect(names(rank_members({query, users, groups, compare}))).toEqual(expected);
    });

    it.each([
        [
            "bo",
            [
                "Bob group",
                "bob 2 group",
                "Bob 1",
                "Bob 2",
                "Bob 3",
                "Bob system group",
                "role:members",
                "Admins of zulip",
                "A Zulip user",
                "Zman",
                "role:everyone",
            ],
        ],
        [
            "ever",
            [
                "role:members",
                "role:everyone",
                "Admins of zulip",
                "Bob group",
                "bob 2 group",
                "A Zulip user",
                "Bob 1",
                "Bob 2",
                "Bob 3",
                "Zman",
                "Bob system group",
            ],
        ],
    ])("suggests whom to add to a channel for %j", (query, expected) => {
        const compare = (a: MemberItem, b: MemberItem): number => compare_added_members(a, b, true);
        expect(names(rank_members({query, users, groups, compare}))).toEqual(expected);
    });
});
