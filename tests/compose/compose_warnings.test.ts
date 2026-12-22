import {describe, expect, it} from "vitest";

import {
    can_subscribe_others,
    channels_needing_subscribers,
    compose_warnings,
    find_channel_links,
    find_group_mentions,
    find_user_mentions,
    is_user_subscribed,
    warning_key,
} from "../../src/compose/compose_warnings.ts";
import type {ComposeWarning} from "../../src/compose/compose_warnings.ts";
import {can_mention_many_users} from "../../src/state/permissions.ts";
import type {AppState} from "../../src/state/types.ts";
import {
    make_app_state,
    make_channel,
    make_channel_info,
    make_user,
    make_user_group,
} from "../fixtures/app_state.ts";

// Iago (11) composes. Denmark (9) has Iago and Hamlet (8); Verona
// (10) is private, with Iago only. Othello (12) is in neither.
function make_state(fields: Partial<AppState> = {}): AppState {
    const state = make_app_state({
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark"}),
            10: make_channel({stream_id: 10, name: "Verona", invite_only: true}),
        },
        unsubscribed_channels: {
            11: make_channel_info({stream_id: 11, name: "Scotland"}),
            12: make_channel_info({stream_id: 12, name: "Rome", invite_only: true}),
        },
        channel_subscribers: {
            9: {status: "loaded", subscribed: {8: true, 11: true}},
            10: {status: "loaded", subscribed: {11: true}},
        },
        user_groups: {
            1: make_user_group({id: 1, name: "Danes", members: [8]}),
            2: make_user_group({id: 2, name: "Moors", members: [12]}),
            3: make_user_group({id: 3, name: "Old", members: [12], deactivated: true}),
            4: make_user_group({id: 4, name: "Everyone", members: [11]}),
        },
        ...fields,
    });
    state.realm.realm_can_add_subscribers_group = 4;
    return state;
}

const denmark = {kind: "channel", channel_id: 9, topic: "lunch"} as const;

describe("find_user_mentions", () => {
    const state = make_state();

    it("finds mentions by name, by name and id, and by id", () => {
        expect(
            find_user_mentions(
                "@**King Hamlet** and @**Othello, the Moor of Venice|12** and @**|11**",
                state,
            ),
        ).toEqual([8, 12, 11]);
        expect(find_user_mentions("@**king hamlet** @**King Hamlet**", state)).toEqual([8]);
    });

    it("skips silent and wildcard mentions, unknown users and words", () => {
        expect(
            find_user_mentions(
                "@_**King Hamlet** @**all** @**topic** @**Nobody** @**|99** @**x|y** mail@**King Hamlet**",
                state,
            ),
        ).toEqual([]);
        expect(find_user_mentions("(@**King Hamlet**)", state)).toEqual([8]);
    });

    it("skips a name that several active users share", () => {
        const users = {
            ...state.users,
            20: make_user({user_id: 20, full_name: "King Hamlet"}),
            21: make_user({user_id: 21, full_name: "Iago", is_active: false}),
        };
        expect(find_user_mentions("@**King Hamlet** @**Iago**", {users})).toEqual([11]);
    });
});

describe("find_group_mentions", () => {
    it("finds active groups by name", () => {
        const state = make_state();
        expect(
            find_group_mentions("@*danes* @_*Moors* @*Old* @*Nobody* @**King Hamlet**", state),
        ).toEqual([1]);
        expect(find_group_mentions("@*Danes* @*Moors* @*Danes*", state)).toEqual([1, 2]);
    });
});

describe("find_channel_links", () => {
    it("finds linked channels, with or without a topic", () => {
        const state = make_state();
        expect(
            find_channel_links("#**verona** #**Rome>plans@42** #**Atlantis** #**Denmark", state),
        ).toEqual([10, 12]);
    });
});

describe("is_user_subscribed", () => {
    it("knows only loaded subscribers, and the user's own subscriptions", () => {
        const state = make_state({
            channel_subscribers: {
                9: {status: "loaded", subscribed: {8: true}},
                10: {status: "loading", subscribed: {}},
            },
        });
        expect(is_user_subscribed(state, 9, 8)).toBe(true);
        expect(is_user_subscribed(state, 9, 12)).toBe(false);
        expect(is_user_subscribed(state, 10, 8)).toBeUndefined();
        expect(is_user_subscribed(state, 11, 8)).toBeUndefined();
        expect(is_user_subscribed(state, 9, 11)).toBe(true);
        expect(is_user_subscribed(state, 11, 11)).toBe(false);
    });
});

describe("permissions", () => {
    it("lets administrators and permitted users subscribe others", () => {
        const state = make_state();
        const denmark_channel = state.channels[9]!;
        expect(can_subscribe_others(state, denmark_channel)).toBe(true);
        state.realm.realm_can_add_subscribers_group = {direct_members: [], direct_subgroups: []};
        expect(can_subscribe_others(state, denmark_channel)).toBe(false);
        expect(
            can_subscribe_others(state, {
                ...denmark_channel,
                can_add_subscribers_group: {direct_members: [11], direct_subgroups: []},
            }),
        ).toBe(true);
        expect(
            can_subscribe_others(state, {
                ...denmark_channel,
                can_administer_channel_group: {direct_members: [11], direct_subgroups: []},
            }),
        ).toBe(true);
        state.users[11] = make_user({user_id: 11, full_name: "Iago", role: 200});
        expect(can_subscribe_others(state, denmark_channel)).toBe(true);
        // Without access to the channel's content, no one may.
        expect(can_subscribe_others(state, state.unsubscribed_channels[12]!)).toBe(false);
        state.users[11] = make_user({user_id: 11, full_name: "Iago", role: 600, is_guest: true});
        expect(can_subscribe_others(state, {...denmark_channel, is_web_public: true})).toBe(false);
    });

    it("checks who may mention many users", () => {
        const state = make_state();
        state.realm.realm_can_mention_many_users_group = 4;
        expect(can_mention_many_users(state)).toBe(true);
        state.realm.realm_can_mention_many_users_group = 1;
        expect(can_mention_many_users(state)).toBe(false);
    });
});

describe("compose_warnings", () => {
    it("warns about a channel the user is not subscribed to", () => {
        const state = make_state();
        expect(
            compose_warnings({kind: "channel", channel_id: 11, topic: ""}, "@**Othello**", state),
        ).toEqual([{kind: "not_subscribed", channel_id: 11, can_subscribe: true}]);
        expect(compose_warnings({kind: "channel", channel_id: 12, topic: ""}, "", state)).toEqual([
            {kind: "not_subscribed", channel_id: 12, can_subscribe: false},
        ]);
        expect(compose_warnings({kind: "channel", channel_id: 99, topic: ""}, "", state)).toEqual([
            {kind: "channel_does_not_exist", channel_id: 99},
        ]);
        expect(
            compose_warnings({kind: "channel", channel_id: undefined, topic: ""}, "", state),
        ).toEqual([]);
    });

    it("warns about mentioned users who are not subscribed", () => {
        const state = make_state();
        state.users[13] = make_user({user_id: 13, full_name: "Bot", is_bot: true});
        state.users[14] = make_user({user_id: 14, full_name: "Gone", is_active: false});
        expect(
            compose_warnings(
                denmark,
                "@**King Hamlet** @**Othello, the Moor of Venice** @**Bot** @**Gone|14** @**Iago**",
                state,
            ),
        ).toEqual([
            {
                kind: "recipient_not_subscribed",
                channel_id: 9,
                user_id: 12,
                can_subscribe_others: true,
            },
        ]);
        state.channel_subscribers = {};
        expect(compose_warnings(denmark, "@**Othello, the Moor of Venice**", state)).toEqual([]);
    });

    it("warns about mentioned groups with no subscribed members", () => {
        const state = make_state();
        state.user_groups[5] = make_user_group({id: 5, name: "Empty"});
        state.user_groups[6] = make_user_group({id: 6, name: "Parents", direct_subgroup_ids: [1]});
        state.users[14] = make_user({user_id: 14, is_active: false});
        state.user_groups[7] = make_user_group({id: 7, name: "Ghosts", members: [8, 14]});
        state.channel_subscribers[9] = {status: "loaded", subscribed: {11: true, 14: true}};
        expect(
            compose_warnings(denmark, "@*Danes* @*Moors* @*Empty* @*Ghosts* @*Parents*", state),
        ).toEqual([
            {kind: "group_not_subscribed", channel_id: 9, group_id: 1},
            {kind: "group_not_subscribed", channel_id: 9, group_id: 2},
            {kind: "group_not_subscribed", channel_id: 9, group_id: 5},
            {kind: "group_not_subscribed", channel_id: 9, group_id: 7},
            {kind: "group_not_subscribed", channel_id: 9, group_id: 6},
        ]);
        state.channel_subscribers = {};
        expect(compose_warnings(denmark, "@*Danes*", state)).toEqual([]);
    });

    it("warns about links to private channels that not everyone can see", () => {
        const state = make_state();
        expect(compose_warnings(denmark, "See #**Verona>plans** and #**Scotland**", state)).toEqual(
            [{kind: "private_channel_link", channel_id: 9, linked_channel_id: 10}],
        );
        // Everyone in Verona is in Denmark.
        expect(
            compose_warnings({kind: "channel", channel_id: 10, topic: "x"}, "#**Denmark**", state),
        ).toEqual([]);
        // A link to the channel itself warns about nothing.
        expect(
            compose_warnings({kind: "channel", channel_id: 10, topic: "x"}, "#**Verona**", state),
        ).toEqual([]);
        state.channel_subscribers[10] = {status: "loaded", subscribed: {8: true, 11: true}};
        expect(compose_warnings(denmark, "#**Verona**", state)).toEqual([]);
        state.channel_subscribers[12] = {status: "failed", subscribed: {}};
        expect(compose_warnings(denmark, "#**Rome**", state)).toEqual([
            {kind: "private_channel_link", channel_id: 9, linked_channel_id: 12},
        ]);
        state.channel_subscribers[12] = {status: "loading", subscribed: {}};
        expect(compose_warnings(denmark, "#**Rome**", state)).toEqual([]);
    });

    it("warns about a resolved topic once there is a message", () => {
        const state = make_state();
        const resolved = {kind: "channel", channel_id: 9, topic: "✔ lunch"} as const;
        expect(compose_warnings(resolved, "", state)).toEqual([]);
        expect(compose_warnings(resolved, "Hi", state)).toEqual([
            {kind: "topic_resolved", channel_id: 9, topic: "✔ lunch"},
        ]);
    });

    it("warns about guests among direct message recipients", () => {
        const state = make_state();
        state.users[20] = make_user({user_id: 20, full_name: "Guest", is_guest: true});
        state.users[11] = make_user({user_id: 11, full_name: "Iago", is_guest: true});
        expect(compose_warnings({kind: "dm", user_ids: [8, 20, 11]}, "", state)).toEqual([
            {kind: "guest_in_dm", user_ids: [20]},
        ]);
        expect(compose_warnings({kind: "dm", user_ids: [8]}, "", state)).toEqual([]);
        state.realm.realm_enable_guest_user_dm_warning = false;
        expect(compose_warnings({kind: "dm", user_ids: [20]}, "", state)).toEqual([]);
    });
});

describe("channels_needing_subscribers", () => {
    it("names the channels whose subscribers the warnings need", () => {
        const state = make_state({channel_subscribers: {}});
        expect(channels_needing_subscribers(denmark, "Hi", state)).toEqual([]);
        expect(channels_needing_subscribers(denmark, "@**Iago**", state)).toEqual([]);
        expect(channels_needing_subscribers(denmark, "@**King Hamlet**", state)).toEqual([9]);
        expect(channels_needing_subscribers(denmark, "@*Danes*", state)).toEqual([9]);
        expect(
            channels_needing_subscribers(
                denmark,
                "#**Verona** #**Rome** #**Scotland** #**Denmark**",
                state,
            ),
        ).toEqual([9, 10, 12]);
        state.channel_subscribers[9] = {status: "loading", subscribed: {}};
        expect(channels_needing_subscribers(denmark, "#**Verona**", state)).toEqual([10]);
        expect(
            channels_needing_subscribers({kind: "channel", channel_id: 11, topic: ""}, "x", state),
        ).toEqual([]);
        expect(channels_needing_subscribers({kind: "dm", user_ids: [8]}, "x", state)).toEqual([]);
    });
});

describe("warning_key", () => {
    it("names each warning by what it is about", () => {
        const warnings: ComposeWarning[] = [
            {kind: "not_subscribed", channel_id: 9, can_subscribe: true},
            {kind: "channel_does_not_exist", channel_id: 9},
            {
                kind: "recipient_not_subscribed",
                channel_id: 9,
                user_id: 8,
                can_subscribe_others: false,
            },
            {kind: "group_not_subscribed", channel_id: 9, group_id: 1},
            {kind: "private_channel_link", channel_id: 9, linked_channel_id: 10},
            {kind: "guest_in_dm", user_ids: [8, 12]},
            {kind: "topic_resolved", channel_id: 9, topic: "✔ x"},
        ];
        expect(warnings.map((warning) => warning_key(warning))).toEqual([
            "not_subscribed:9",
            "channel_does_not_exist:9",
            "recipient_not_subscribed:9:8",
            "group_not_subscribed:9:1",
            "private_channel_link:9:10",
            "guest_in_dm:8,12",
            "topic_resolved:9:✔ x",
        ]);
    });
});
