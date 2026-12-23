import {describe, expect, it} from "vitest";

import {
    add_email_pills,
    can_invite_users,
    expiry_minutes,
    guest_visible_user_count,
    guests_can_access_all_users,
    invite_channel_options,
    invite_channel_suggestions,
    invite_group_options,
    parse_email,
    role_options,
} from "../../src/invite/invite_form.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";

// Iago (11) is a member, in role:members (14) but not in
// role:administrators (11).
function invite_state(role = 400): AppState {
    return make_app_state({
        users: {
            11: make_user({user_id: 11, full_name: "Iago", role, is_guest: role === 600}),
        },
        user_groups: {
            9: make_user_group({id: 9, name: "role:nobody", is_system_group: true}),
            11: make_user_group({
                id: 11,
                name: "role:administrators",
                members: [8],
                is_system_group: true,
            }),
            14: make_user_group({
                id: 14,
                name: "role:members",
                members: [8, 11],
                is_system_group: true,
            }),
            15: make_user_group({
                id: 15,
                name: "role:everyone",
                direct_subgroup_ids: [14],
                is_system_group: true,
            }),
            24: make_user_group({id: 24, name: "hamletcharacters", can_add_members_group: 14}),
            25: make_user_group({id: 25, name: "leadership", can_add_members_group: 11}),
            26: make_user_group({
                id: 26,
                name: "actors",
                can_add_members_group: 14,
                deactivated: true,
            }),
        },
    });
}

describe("can_invite_users", () => {
    it("follows the organization's invitation settings", () => {
        const state = invite_state();
        state.realm.realm_can_invite_users_group = 11;
        state.realm.realm_create_multiuse_invite_group = 11;
        expect(can_invite_users(state)).toBe(false);
        state.realm.realm_create_multiuse_invite_group = 14;
        expect(can_invite_users(state)).toBe(true);
        state.realm.realm_create_multiuse_invite_group = 11;
        state.realm.realm_can_invite_users_group = 14;
        expect(can_invite_users(state)).toBe(true);
    });

    it("never lets guests invite", () => {
        const state = invite_state(600);
        state.realm.realm_can_invite_users_group = {direct_members: [11], direct_subgroups: []};
        expect(can_invite_users(state)).toBe(false);
    });
});

describe("role_options", () => {
    it("offers higher roles only to administrators and owners", () => {
        const labels = (role: number): string[] =>
            role_options(invite_state(role)).map((option) => option.label);
        expect(labels(400)).toEqual(["Guests", "Members"]);
        expect(labels(300)).toEqual(["Guests", "Members"]);
        expect(labels(200)).toEqual(["Guests", "Members", "Moderators", "Administrators"]);
        expect(labels(100)).toEqual([
            "Guests",
            "Members",
            "Moderators",
            "Administrators",
            "Owners",
        ]);
    });
});

describe("invite_channel_options", () => {
    it("lists the channels the user may subscribe others to", () => {
        const state = invite_state();
        state.realm.realm_can_add_subscribers_group = 14;
        state.channels = {
            20: make_channel({stream_id: 20, name: "Verona"}),
            21: make_channel({stream_id: 21, name: "Denmark", invite_only: true}),
        };
        state.unsubscribed_channels = {22: make_channel_info({stream_id: 22, name: "Rome"})};
        state.unsubscribed_channels[23] = make_channel_info({
            stream_id: 23,
            name: "secret",
            invite_only: true,
        });
        expect(invite_channel_options(state).map((channel) => channel.name)).toEqual([
            "Denmark",
            "Rome",
            "Verona",
        ]);
        state.realm.realm_can_add_subscribers_group = 11;
        expect(invite_channel_options(state)).toEqual([]);
    });
});

describe("invite_channel_suggestions", () => {
    it("suggests the channels not chosen whose name holds the query", () => {
        const state = invite_state();
        state.realm.realm_can_add_subscribers_group = 14;
        state.channels = {
            20: make_channel({stream_id: 20, name: "Verona"}),
            21: make_channel({stream_id: 21, name: "Denmark"}),
            22: make_channel({stream_id: 22, name: "Venice"}),
            23: make_channel({stream_id: 23, name: "England"}),
        };
        state.unsubscribed_channels = {};
        const names = (query: string, chosen: number[] = []): string[] =>
            invite_channel_suggestions(state, query, chosen).map((channel) => channel.name);
        expect(names("")).toEqual(["Denmark", "England", "Venice", "Verona"]);
        expect(names("ve", [22])).toEqual(["Verona"]);
        expect(names(" #MARK ")).toEqual(["Denmark"]);
        // Names that begin with the query come first.
        expect(names("en")).toEqual(["England", "Denmark", "Venice"]);
    });
});

describe("invite_group_options", () => {
    it("lists active groups the user may add members to", () => {
        expect(invite_group_options(invite_state()).map((group) => group.name)).toEqual([
            "hamletcharacters",
        ]);
    });
});

describe("expiry_minutes", () => {
    const custom = (
        value: string,
        unit: "minutes" | "hours" | "days" | "weeks" = "days",
    ): {value: string; unit: "minutes" | "hours" | "days" | "weeks"} => ({
        value,
        unit,
    });

    it("reads the chosen and custom times", () => {
        expect(expiry_minutes("1440", custom("10"))).toBe(1440);
        expect(expiry_minutes("never", custom("10"))).toBeNull();
        expect(expiry_minutes("custom", custom("2", "hours"))).toBe(120);
        expect(expiry_minutes("custom", custom(" 3 ", "weeks"))).toBe(3 * 7 * 24 * 60);
    });

    it("rejects custom times that are not positive whole numbers", () => {
        expect(expiry_minutes("custom", custom("0"))).toBeUndefined();
        expect(expiry_minutes("custom", custom("1.5"))).toBeUndefined();
        expect(expiry_minutes("custom", custom(""))).toBeUndefined();
    });
});

describe("parse_email", () => {
    it("reads addresses, with or without a name", () => {
        expect(parse_email(" hamlet@zulip.com ")).toEqual({
            email: "hamlet@zulip.com",
            address: "hamlet@zulip.com",
            name: undefined,
        });
        expect(parse_email('"King Hamlet" <hamlet@zulip.com>')).toEqual({
            email: '"King Hamlet" <hamlet@zulip.com>',
            address: "hamlet@zulip.com",
            name: "King Hamlet",
        });
        expect(parse_email("Othello <othello@zulip.com>")?.name).toBe("Othello");
        expect(parse_email("<iago@zulip.com>")?.name).toBeUndefined();
    });

    it("rejects what is not one address", () => {
        for (const text of [
            "",
            "hamlet",
            "hamlet@",
            "@zulip.com",
            "ham let@zulip.com",
            "hamlet@zulip.com othello@zulip.com",
            "Hamlet <hamlet@zulip.com",
        ]) {
            expect(parse_email(text)).toBeUndefined();
        }
    });
});

describe("add_email_pills", () => {
    it("splits on lines and commas, and keeps what is not new to fix", () => {
        const hamlet = parse_email("hamlet@zulip.com")!;
        const {pills, rest} = add_email_pills(
            [hamlet],
            "othello@zulip.com, nobody\n\n hamlet@zulip.com ,iago@zulip.com,othello@zulip.com",
        );
        expect(pills.map((pill) => pill.address)).toEqual([
            "hamlet@zulip.com",
            "othello@zulip.com",
            "iago@zulip.com",
        ]);
        expect(rest).toBe("nobody, hamlet@zulip.com, othello@zulip.com");
    });

    it("keeps the commas of a name in quotes", () => {
        const {pills, rest} = add_email_pills(
            [],
            '"Doe, John" <john@zulip.com>, iago@zulip.com, "Lost, quote@zulip.com',
        );
        expect(pills.map(({name, address}) => [name, address])).toEqual([
            ["Doe, John", "john@zulip.com"],
            [undefined, "iago@zulip.com"],
            [undefined, "quote@zulip.com"],
        ]);
        expect(rest).toBe('"Lost');
    });
});

describe("guests_can_access_all_users", () => {
    it("is true only for role:everyone", () => {
        const state = invite_state();
        state.realm.realm_can_access_all_users_group = 15;
        expect(guests_can_access_all_users(state)).toBe(true);
        state.realm.realm_can_access_all_users_group = 14;
        expect(guests_can_access_all_users(state)).toBe(false);
        state.realm.realm_can_access_all_users_group = {direct_members: [], direct_subgroups: [15]};
        expect(guests_can_access_all_users(state)).toBe(false);
    });
});

describe("guest_visible_user_count", () => {
    it("counts the channels' subscribers once each, without bots", () => {
        const state = invite_state();
        state.users[12] = make_user({user_id: 12});
        state.users[13] = make_user({user_id: 13, is_bot: true});
        state.channel_subscribers = {
            20: {status: "loaded", subscribed: {11: true, 13: true}},
            21: {status: "failed", subscribed: {11: true, 12: true, 14: false}},
            22: {status: "loading", subscribed: {}},
        };
        expect(guest_visible_user_count(state, [])).toBe(0);
        expect(guest_visible_user_count(state, [20, 21])).toBe(2);
        expect(guest_visible_user_count(state, [20, 22])).toBeUndefined();
        expect(guest_visible_user_count(state, [23])).toBeUndefined();
    });
});
