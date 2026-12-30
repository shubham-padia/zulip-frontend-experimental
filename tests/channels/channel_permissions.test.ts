import {describe, expect, it} from "vitest";

import {
    can_archive_channel,
    can_change_permissions_requiring_content_access,
    can_change_permissions_requiring_metadata_access,
    can_create_channels,
    can_preview_channel,
    can_set_realm_limited_setting,
    can_subscribe_others,
    can_toggle_subscription,
    can_unsubscribe_others,
    creatable_channel_privacies,
    has_content_access,
    has_metadata_access,
} from "../../src/channels/channel_permissions.ts";
import {
    can_administer_channel,
    get_channel_administrator_ids,
} from "../../src/state/permissions.ts";
import type {AppState, Channel} from "../../src/state/types.ts";
import {ROLE_ADMINISTRATOR, ROLE_GUEST, ROLE_MEMBER} from "../../src/user_roles.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_system_group, make_user_group, system_group_ids} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";

// The current user, Iago (11), is a member: in group 14 but not in
// the administrators' group 11.
function state_for(options: {is_guest?: boolean} = {}): AppState {
    return make_app_state({
        users: {
            11: make_user({user_id: 11, full_name: "Iago", is_guest: options.is_guest ?? false}),
        },
        user_groups: {
            11: make_user_group({id: 11, name: "role:administrators", members: [8]}),
            14: make_user_group({id: 14, name: "role:members", members: [8, 11]}),
            15: make_user_group({id: 15, name: "role:everyone", direct_subgroup_ids: [14]}),
        },
    });
}

it("lists everyone who may administer a channel", () => {
    const state = state_for();
    for (const [user_id, role] of [
        [21, ROLE_ADMINISTRATOR],
        [22, ROLE_MEMBER],
        [23, ROLE_GUEST],
    ] as const) {
        state.users[user_id] = make_user({user_id, role, is_guest: role === ROLE_GUEST});
    }
    const channel = make_channel_info({
        stream_id: 20,
        can_administer_channel_group: {direct_members: [22, 23], direct_subgroups: []},
    });
    expect([...get_channel_administrator_ids(state, channel)]).toEqual([21, 22]);
});

describe("has_content_access", () => {
    it("allows public channels to members but not to guests", () => {
        const channel = make_channel_info({stream_id: 20});
        expect(has_content_access(state_for(), channel)).toBe(true);
        expect(has_content_access(state_for({is_guest: true}), channel)).toBe(false);
    });

    it("allows web-public channels to everyone", () => {
        const channel = make_channel_info({stream_id: 20, is_web_public: true});
        expect(has_content_access(state_for({is_guest: true}), channel)).toBe(true);
    });

    it("allows private channels only through their subscribe permissions", () => {
        const state = state_for();
        const channel = make_channel_info({stream_id: 20, invite_only: true});
        expect(has_content_access(state, channel)).toBe(false);
        expect(
            has_content_access(state, {
                ...channel,
                can_subscribe_group: {direct_members: [11], direct_subgroups: []},
            }),
        ).toBe(true);
        expect(has_content_access(state, {...channel, can_add_subscribers_group: 15})).toBe(true);
        // Guests never get in through a group.
        expect(
            has_content_access(state_for({is_guest: true}), {
                ...channel,
                can_subscribe_group: {direct_members: [11], direct_subgroups: []},
            }),
        ).toBe(false);
    });
});

describe("can_toggle_subscription", () => {
    it("always lets a subscriber unsubscribe", () => {
        const state = state_for({is_guest: true});
        state.channels[20] = make_channel({stream_id: 20, invite_only: true});
        expect(can_toggle_subscription(state, state.channels[20])).toBe(true);
        expect(
            can_toggle_subscription(state, make_channel_info({stream_id: 21, invite_only: true})),
        ).toBe(false);
    });
});

describe("can_subscribe_others", () => {
    it("follows the organization's setting for readable channels", () => {
        const state = state_for();
        const channel = make_channel_info({stream_id: 20});
        state.realm.realm_can_add_subscribers_group = 14;
        expect(can_subscribe_others(state, channel)).toBe(true);
        state.realm.realm_can_add_subscribers_group = 11;
        expect(can_subscribe_others(state, channel)).toBe(false);
        // Guests never may, even when named.
        const guest_state = state_for({is_guest: true});
        guest_state.realm.realm_can_add_subscribers_group = 15;
        guest_state.channels[20] = make_channel({stream_id: 20});
        expect(can_subscribe_others(guest_state, guest_state.channels[20])).toBe(false);
    });

    it("lets channel and organization administrators subscribe others", () => {
        const state = state_for();
        state.realm.realm_can_add_subscribers_group = 11;
        const channel = make_channel_info({stream_id: 20, can_administer_channel_group: 14});
        expect(can_subscribe_others(state, channel)).toBe(true);
        expect(can_subscribe_others(state, {...channel, can_administer_channel_group: 9})).toBe(
            false,
        );
        expect(can_subscribe_others(state, {...channel, can_add_subscribers_group: 14})).toBe(true);
        state.users[11]!.role = 200;
        expect(can_subscribe_others(state, {...channel, can_administer_channel_group: 9})).toBe(
            true,
        );
    });

    it("needs access to a private channel's content", () => {
        const state = state_for();
        state.users[11]!.role = 200;
        const channel = make_channel_info({stream_id: 20, invite_only: true});
        expect(can_subscribe_others(state, channel)).toBe(false);
        state.channels[20] = make_channel({stream_id: 20, invite_only: true});
        expect(can_subscribe_others(state, state.channels[20])).toBe(true);
    });
});

describe("creatable_channel_privacies", () => {
    it("follows the realm's groups", () => {
        const state = state_for();
        expect(creatable_channel_privacies(state)).toEqual(["public", "private"]);
        state.realm.realm_can_create_web_public_channel_group = 14;
        expect(creatable_channel_privacies(state)).toEqual(["public", "private", "web_public"]);
        state.realm.realm_can_create_public_channel_group = 11;
        expect(creatable_channel_privacies(state)).toEqual(["private", "web_public"]);
        expect(can_create_channels(state)).toBe(true);
    });

    it("needs spectator access for web-public channels", () => {
        const state = state_for();
        state.realm.realm_can_create_web_public_channel_group = 14;
        state.realm.realm_enable_spectator_access = false;
        expect(creatable_channel_privacies(state)).toEqual(["public", "private"]);
        state.realm.realm_enable_spectator_access = true;
        state.realm.server_web_public_streams_enabled = false;
        expect(creatable_channel_privacies(state)).toEqual(["public", "private"]);
    });

    it("lets guests create no channels", () => {
        const state = state_for({is_guest: true});
        state.realm.realm_can_create_public_channel_group = 15;
        expect(creatable_channel_privacies(state)).toEqual([]);
        expect(can_create_channels(state)).toBe(false);
    });
});

function settings_state(options: {role?: number} = {}): AppState {
    const state = state_for({is_guest: options.role === 600});
    state.users[11] = make_user({
        user_id: 11,
        role: options.role ?? 400,
        is_guest: options.role === 600,
    });
    state.settings_data = {
        realm_can_add_subscribers_group: 11,
        realm_can_set_topics_policy_group: 14,
    };
    return state;
}

describe("channel settings permissions", () => {
    it("lets organization administrators administer any channel", () => {
        const channel = make_channel_info({stream_id: 20});
        expect(can_administer_channel(settings_state(), channel)).toBe(false);
        expect(can_administer_channel(settings_state({role: 200}), channel)).toBe(true);
        expect(
            can_administer_channel(settings_state(), {
                ...channel,
                can_administer_channel_group: 14,
            }),
        ).toBe(true);
        // Guests never administer channels through a group.
        expect(
            can_administer_channel(settings_state({role: 600}), {
                ...channel,
                can_administer_channel_group: {direct_members: [11], direct_subgroups: []},
            }),
        ).toBe(false);
    });

    it("needs metadata access for names and content access for permissions", () => {
        const admin = settings_state({role: 200});
        const public_channel = make_channel_info({stream_id: 20});
        const private_channel = make_channel_info({stream_id: 21, invite_only: true});
        expect(has_metadata_access(admin, public_channel)).toBe(true);
        expect(has_metadata_access(admin, private_channel)).toBe(true);
        expect(can_change_permissions_requiring_metadata_access(admin, private_channel)).toBe(true);
        expect(can_change_permissions_requiring_content_access(admin, private_channel)).toBe(false);
        admin.channels[21] = make_channel({stream_id: 21, invite_only: true});
        expect(can_change_permissions_requiring_content_access(admin, admin.channels[21])).toBe(
            true,
        );

        const member = settings_state();
        expect(has_metadata_access(member, private_channel)).toBe(false);
        expect(has_metadata_access(member, {...private_channel, can_subscribe_group: 14})).toBe(
            true,
        );
        expect(
            has_metadata_access(member, {...private_channel, can_add_subscribers_group: 14}),
        ).toBe(true);
        expect(has_metadata_access(member, {...private_channel, is_web_public: true})).toBe(true);
        expect(has_metadata_access(settings_state({role: 600}), public_channel)).toBe(false);
        expect(can_change_permissions_requiring_metadata_access(member, public_channel)).toBe(
            false,
        );
    });

    it("archives only channels that are not archived yet", () => {
        const admin = settings_state({role: 200});
        const channel = make_channel_info({stream_id: 20});
        expect(can_archive_channel(admin, channel)).toBe(true);
        expect(can_archive_channel(admin, {...channel, is_archived: true})).toBe(false);
        expect(can_archive_channel(settings_state(), channel)).toBe(false);
    });

    it("previews channels whose history subscribers can see", () => {
        const member = settings_state();
        const channel = make_channel_info({stream_id: 20});
        expect(can_preview_channel(member, channel)).toBe(true);
        expect(
            can_preview_channel(member, {...channel, history_public_to_subscribers: false}),
        ).toBe(false);
        expect(can_preview_channel(member, {...channel, invite_only: true})).toBe(false);
    });

    it("lets users unsubscribe others through the channel", () => {
        const member = settings_state();
        const channel = make_channel_info({stream_id: 20});
        expect(can_unsubscribe_others(member, channel)).toBe(false);
        expect(can_unsubscribe_others(member, {...channel, can_remove_subscribers_group: 14})).toBe(
            true,
        );
        expect(can_unsubscribe_others(settings_state({role: 200}), channel)).toBe(true);
        // Guests in an everyone group may, where the setting allows it,
        // but only for channels they can see.
        const guest = settings_state({role: 600});
        const subscribed = make_channel({stream_id: 20, can_remove_subscribers_group: 15});
        guest.channels[20] = subscribed;
        expect(can_unsubscribe_others(guest, subscribed)).toBe(true);
        expect(
            can_unsubscribe_others(guest, {
                ...make_channel_info({stream_id: 22}),
                can_remove_subscribers_group: 15,
            }),
        ).toBe(false);
    });

    it("needs the realm's permission too for realm-limited settings", () => {
        const member = settings_state();
        const channel = make_channel_info({stream_id: 20, can_administer_channel_group: 14});
        expect(
            can_set_realm_limited_setting(member, channel, "realm_can_set_topics_policy_group"),
        ).toBe(true);
        expect(
            can_set_realm_limited_setting(
                member,
                channel,
                "realm_can_set_delete_message_policy_group",
            ),
        ).toBe(false);
        expect(
            can_set_realm_limited_setting(
                member,
                make_channel_info({stream_id: 21}),
                "realm_can_set_topics_policy_group",
            ),
        ).toBe(false);
        // A new channel has no permissions of its own yet.
        expect(
            can_set_realm_limited_setting(member, undefined, "realm_can_set_topics_policy_group"),
        ).toBe(true);
        expect(
            can_set_realm_limited_setting(
                member,
                undefined,
                "realm_can_set_delete_message_policy_group",
            ),
        ).toBe(false);
        expect(
            can_set_realm_limited_setting(
                settings_state({role: 100}),
                make_channel_info({stream_id: 21}),
                "realm_can_set_delete_message_policy_group",
            ),
        ).toBe(true);
    });
});

// The table of access_cases in web/tests/stream_data.test.cjs in zulip/zulip.
describe("access to channels, as in Zulip's tests", () => {
    type AccessCase = {channel: Partial<Channel>; subscribed?: boolean; role?: number};
    // A group of the current user.
    const me_group = {direct_members: [11], direct_subgroups: []};
    const web_public = {is_web_public: true};
    const private_channel = {invite_only: true};
    const protected_history = {invite_only: true, history_public_to_subscribers: false};
    const nothing = {metadata: false, content: false, preview: false};
    const everything = {metadata: true, content: true, preview: true};

    it.each([
        [
            "a subscriber in a private channel with protected history",
            {channel: protected_history, subscribed: true},
            {metadata: true, content: true, preview: false},
        ],
        ["anyone in a web-public channel", {channel: web_public}, everything],
        ["others in a private channel", {channel: protected_history}, nothing],
        [
            "an administrator in a private channel",
            {channel: private_channel, role: ROLE_ADMINISTRATOR},
            {metadata: true, content: false, preview: false},
        ],
        [
            "a subscriber in a private channel",
            {channel: private_channel, subscribed: true},
            everything,
        ],
        [
            "a subscribed guest in a public channel",
            {channel: {}, subscribed: true, role: ROLE_GUEST},
            everything,
        ],
        ["other guests in a public channel", {channel: {}, role: ROLE_GUEST}, nothing],
        ["a guest in a web-public channel", {channel: web_public, role: ROLE_GUEST}, everything],
        ["a member in a public channel", {channel: {}}, everything],
        [
            "a member in a public channel with protected history",
            {channel: {history_public_to_subscribers: false}},
            {metadata: true, content: true, preview: false},
        ],
        [
            "someone who may add subscribers",
            {channel: {...private_channel, can_add_subscribers_group: me_group}},
            everything,
        ],
        [
            "someone who may subscribe",
            {channel: {...private_channel, can_subscribe_group: me_group}},
            everything,
        ],
        [
            "someone who may administer the channel",
            {channel: {...private_channel, can_administer_channel_group: me_group}},
            {metadata: true, content: false, preview: false},
        ],
        [
            "a subscriber who may administer the channel",
            {
                channel: {...private_channel, can_administer_channel_group: me_group},
                subscribed: true,
            },
            everything,
        ],
        [
            "a guest who may administer the channel",
            {
                channel: {...private_channel, can_administer_channel_group: me_group},
                role: ROLE_GUEST,
            },
            nothing,
        ],
        [
            "a guest who may add subscribers",
            {channel: {...private_channel, can_add_subscribers_group: me_group}, role: ROLE_GUEST},
            nothing,
        ],
        [
            "a guest who may subscribe",
            {channel: {...private_channel, can_subscribe_group: me_group}, role: ROLE_GUEST},
            nothing,
        ],
    ])("decides for %s", (_name, options: AccessCase, expected) => {
        const nobody_id = system_group_ids.nobody;
        const channel = make_channel({
            stream_id: 777,
            can_add_subscribers_group: nobody_id,
            can_administer_channel_group: nobody_id,
            can_subscribe_group: nobody_id,
            history_public_to_subscribers: true,
            ...options.channel,
        });
        const state = make_app_state({
            users: {11: make_user({user_id: 11, role: options.role ?? ROLE_MEMBER})},
            user_groups: make_system_group("nobody"),
            [options.subscribed === true ? "channels" : "unsubscribed_channels"]: {777: channel},
        });
        expect({
            metadata: has_metadata_access(state, channel),
            content: has_content_access(state, channel),
            preview: can_preview_channel(state, channel),
        }).toEqual(expected);
    });
});
