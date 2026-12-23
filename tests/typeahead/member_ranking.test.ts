import {expect, it} from "vitest";

import type {MemberItem} from "../../src/typeahead/member_ranking.ts";
import {
    compare_added_members,
    compare_permission_holders,
} from "../../src/typeahead/member_ranking.ts";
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
    expect(names(items.toSorted(compare_permission_holders))).toEqual([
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
