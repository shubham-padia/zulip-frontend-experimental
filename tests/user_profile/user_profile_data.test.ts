import {describe, expect, it} from "vitest";

import type {AppState, User} from "../../src/state/types.ts";
import {
    bot_type_text,
    can_admin_user,
    can_manage_profile,
    can_unsubscribe_user,
    channels_to_subscribe,
    date_joined_text,
    groups_to_join,
    manage_tab_label,
    profile_role_text,
    reactivation_text,
    user_channels,
    user_group_rows,
} from "../../src/user_profile/user_profile_data.ts";
import {ROLE_ADMINISTRATOR, ROLE_GUEST, ROLE_MODERATOR, ROLE_OWNER} from "../../src/user_roles.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_system_group, make_user_group, system_group_ids} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";

const hamlet = make_user({user_id: 8, full_name: "King Hamlet"});
const deactivated = make_user({user_id: 13, full_name: "Polonius", is_active: false});
const my_bot = make_user({user_id: 20, full_name: "Outgoing bot", is_bot: true, bot_owner_id: 11});
const other_bot = make_user({user_id: 21, is_bot: true, bot_owner_id: 8});
const system_bot = make_user({user_id: 22, is_bot: true, is_system_bot: true});

// Iago's organization, where Iago has the role.
function make_state(options: {role?: number; fields?: Partial<AppState>} = {}): AppState {
    const {role = 400, fields} = options;
    const is_admin = role <= ROLE_ADMINISTRATOR;
    return make_app_state({
        users: {
            8: hamlet,
            11: make_user({user_id: 11, full_name: "Iago", role}),
            13: deactivated,
            20: my_bot,
            21: other_bot,
            22: system_bot,
        },
        user_groups: {
            ...make_system_group("nobody"),
            ...make_system_group("administrators", {members: is_admin ? [11] : []}),
            ...make_system_group("everyone", {members: [8, 11, 20, 21]}),
        },
        ...fields,
    });
}

const me = (state: AppState): User => state.users[11]!;
const names = (items: {name: string}[]): string[] => items.map((item) => item.name);

describe("texts", () => {
    it("names a user's role, or a bot", () => {
        expect(profile_role_text(hamlet)).toBe("Member");
        expect(profile_role_text(make_user({user_id: 9, role: ROLE_GUEST}))).toBe("Guest");
        expect(profile_role_text(make_user({user_id: 9, role: ROLE_OWNER}))).toBe("Owner");
        expect(profile_role_text({...my_bot, role: ROLE_MODERATOR})).toBe("Bot (moderator)");
        expect(profile_role_text(system_bot)).toBe("System bot");
    });

    it("names a bot's type", () => {
        expect([1, 2, 3, 4].map((bot_type) => bot_type_text(bot_type))).toEqual([
            "Generic bot",
            "Incoming webhook",
            "Outgoing webhook",
            "Embedded bot",
        ]);
        expect(bot_type_text(null)).toBeUndefined();
    });

    it("tells when the user joined, if the server says", () => {
        expect(date_joined_text({...hamlet, date_joined: "2026-01-31T12:00:00+00:00"})).toBe(
            "Jan 31, 2026",
        );
        expect(date_joined_text({...hamlet, date_joined: ""})).toBeUndefined();
        expect(date_joined_text({...hamlet, date_joined: "soon"})).toBeUndefined();
    });

    it("says what reactivating the user does", () => {
        const state = make_state();
        expect(reactivation_text(state, deactivated)).toMatch(
            /^Polonius will have the same role, channel subscriptions/,
        );
        expect(reactivation_text(state, my_bot)).toBe(
            "Are you sure you want to reactivate this bot?",
        );
        expect(reactivation_text(state, {...my_bot, bot_owner_id: 13})).toBe(
            "Because the original owner of this bot Polonius is deactivated, you will become the owner for this bot.",
        );
    });
});

describe("managing the user", () => {
    it("is for administrators, the user, and a bot's owner", () => {
        const member = make_state();
        expect(can_admin_user(member, me(member))).toBe(true);
        expect(can_admin_user(member, my_bot)).toBe(true);
        expect(can_admin_user(member, other_bot)).toBe(false);
        expect(can_admin_user(member, hamlet)).toBe(false);

        // Users change their own profile in the settings.
        expect(can_manage_profile(member, me(member))).toBe(false);
        expect(can_manage_profile(member, my_bot)).toBe(true);
        expect(can_manage_profile(member, hamlet)).toBe(false);
        const admin = make_state({role: ROLE_ADMINISTRATOR});
        expect(can_manage_profile(admin, hamlet)).toBe(true);
        expect(can_manage_profile(admin, other_bot)).toBe(true);
        expect(can_manage_profile(admin, system_bot)).toBe(false);
    });

    it("has a tab named after whom it manages", () => {
        const state = make_state();
        expect(manage_tab_label(state, my_bot)).toBe("Manage bot");
        expect(manage_tab_label(state, me(state))).toBe("Edit profile");
        expect(manage_tab_label(state, hamlet)).toBe("Manage user");
    });
});

describe("channels", () => {
    const channels = {
        channels: {
            9: make_channel({stream_id: 9, name: "Verona"}),
            10: make_channel({stream_id: 10, name: "Denmark"}),
        },
        unsubscribed_channels: {
            30: make_channel_info({stream_id: 30, name: "Rome"}),
            31: make_channel_info({stream_id: 31, name: "secret", invite_only: true}),
        },
    };

    it("lists the current user's from the store, and others' once fetched", () => {
        const state = make_state({fields: channels});
        expect(user_channels(state, 11)).toMatchObject({
            status: "loaded",
            channels: [{name: "Denmark"}, {name: "Verona"}],
        });
        expect(user_channels(state, 8)).toEqual({status: "loading"});
        state.user_subscriptions[8] = {status: "loading", subscribed: {}};
        expect(user_channels(state, 8)).toEqual({status: "loading"});
        state.user_subscriptions[8] = {status: "failed", subscribed: {}};
        expect(user_channels(state, 8)).toEqual({status: "failed"});
        // One they left since, and one the client does not know.
        state.user_subscriptions[8] = {
            status: "loaded",
            subscribed: {9: true, 10: false, 30: true, 99: true},
        };
        expect(user_channels(state, 8)).toMatchObject({
            status: "loaded",
            channels: [{name: "Rome"}, {name: "Verona"}],
        });
    });

    it("offers those that the current user may add the user to", () => {
        const member = make_state({fields: channels});
        expect(names(channels_to_subscribe(member, me(member)))).toEqual(["Rome"]);
        // Only administrators and a bot's owner add other users.
        member.user_subscriptions[8] = {status: "loaded", subscribed: {9: true}};
        expect(channels_to_subscribe(member, hamlet)).toEqual([]);

        const admin = make_state({role: ROLE_ADMINISTRATOR, fields: channels});
        expect(channels_to_subscribe(admin, hamlet)).toEqual([]);
        admin.user_subscriptions[8] = {status: "loaded", subscribed: {9: true}};
        // Not the private channel, which the administrator is not in.
        expect(names(channels_to_subscribe(admin, hamlet))).toEqual(["Denmark", "Rome"]);
        for (const user of [deactivated, system_bot]) {
            admin.user_subscriptions[user.user_id] = {status: "loaded", subscribed: {}};
            expect(channels_to_subscribe(admin, user)).toEqual([]);
        }
    });

    it("lets the user leave, and who may remove others remove them", () => {
        const member = make_state({fields: channels});
        const verona = member.channels[9]!;
        expect(can_unsubscribe_user(member, me(member), verona)).toBe(true);
        expect(can_unsubscribe_user(member, my_bot, verona)).toBe(true);
        expect(can_unsubscribe_user(member, hamlet, verona)).toBe(false);
        const admin = make_state({role: ROLE_ADMINISTRATOR, fields: channels});
        expect(can_unsubscribe_user(admin, hamlet, verona)).toBe(true);
    });
});

describe("user groups", () => {
    function group_state(): AppState {
        const state = make_state();
        const {everyone} = system_group_ids;
        for (const group of [
            make_user_group({id: 40, name: "writers", members: [8]}),
            make_user_group({id: 41, name: "actors", members: [8], can_leave_group: everyone}),
            make_user_group({id: 42, name: "theater", direct_subgroup_ids: [40, 41, 43, 99]}),
            make_user_group({id: 43, name: "audience", members: [11], can_leave_group: everyone}),
            make_user_group({id: 44, name: "old", members: [8], deactivated: true}),
            make_user_group({id: 45, name: "open", can_add_members_group: everyone}),
        ]) {
            state.user_groups[group.id] = group;
        }
        return state;
    }

    it("lists the user's, with the subgroups that they are in through", () => {
        const rows = user_group_rows(group_state(), hamlet);
        expect(
            rows.map(({group, is_direct_member, via_subgroups}) => [
                group.name,
                is_direct_member,
                via_subgroups,
            ]),
        ).toEqual([
            ["actors", true, []],
            ["theater", false, ["actors", "writers"]],
            ["writers", true, []],
        ]);
    });

    it("lets users leave, and managers remove others", () => {
        const state = group_state();
        const can_remove = (user: User): [string, boolean][] =>
            user_group_rows(state, user).map((row) => [row.group.name, row.can_remove]);
        // That they may leave a group is nothing about Hamlet.
        expect(can_remove(hamlet)).toEqual([
            ["actors", false],
            ["theater", false],
            ["writers", false],
        ]);
        expect(can_remove(me(state))).toEqual([
            ["audience", true],
            ["theater", false],
        ]);
        state.user_groups[40]!.can_manage_group = system_group_ids.everyone;
        expect(can_remove(hamlet)).toContainEqual(["writers", true]);
    });

    it("offers those that the current user may add members to", () => {
        const state = group_state();
        expect(names(groups_to_join(state, hamlet))).toEqual(["open"]);
        expect(groups_to_join(state, deactivated)).toEqual([]);
        state.user_groups[45]!.members = [8];
        expect(groups_to_join(state, hamlet)).toEqual([]);
        state.realm.realm_can_manage_all_groups = system_group_ids.everyone;
        expect(names(groups_to_join(state, hamlet))).toEqual(["audience", "theater"]);
    });
});
