import {describe, expect, it} from "vitest";

import {
    can_create_channels,
    can_subscribe_others,
    can_toggle_subscription,
    creatable_channel_privacies,
    has_content_access,
} from "../../src/channels/channel_permissions.ts";
import type {AppState} from "../../src/state/types.ts";
import {
    make_app_state,
    make_channel,
    make_channel_info,
    make_user,
    make_user_group,
} from "../fixtures/app_state.ts";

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
