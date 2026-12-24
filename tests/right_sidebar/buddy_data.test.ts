import {describe, expect, it} from "vitest";

import type {NarrowCanonicalTerm} from "../../src/narrow_terms.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import {
    get_buddy_list_data,
    max_channel_size_to_show_all_subscribers,
    max_size_before_shrinking,
} from "../../src/right_sidebar/buddy_data.ts";
import {narrow_key} from "../../src/state/narrow_key.ts";
import type {AppState, UserPresence} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_info} from "../fixtures/example_channel.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";

// The fixture's offline threshold is 140 seconds.
const active: UserPresence = {active_timestamp: 990, idle_timestamp: 990, server_timestamp: 1000};
const idle: UserPresence = {active_timestamp: 100, idle_timestamp: 990, server_timestamp: 1000};
const offline: UserPresence = {active_timestamp: 100, idle_timestamp: 100, server_timestamp: 1000};

// Iago (11) is the current user.
function make_state(fields: Partial<AppState> = {}): AppState {
    return make_app_state({
        users: {
            8: make_user({user_id: 8, full_name: "King Hamlet"}),
            11: make_user({user_id: 11, full_name: "Iago"}),
            12: make_user({user_id: 12, full_name: "Othello"}),
            13: make_user({user_id: 13, full_name: "aaron"}),
            14: make_user({user_id: 14, full_name: "Cordelia"}),
            15: make_user({user_id: 15, full_name: "Former", is_active: false}),
            16: make_user({user_id: 16, full_name: "Welcome Bot", is_bot: true}),
            17: make_user({user_id: 17, full_name: "Muted"}),
        },
        presences: {8: idle, 12: active, 13: offline, 16: active, 99: active},
        muted_users: {17: 1_764_000_000},
        channel_subscribers: {9: {status: "loaded", subscribed: {8: true, 11: true, 14: true}}},
        ...fields,
    });
}

const combined_feed: Narrow = {kind: "combined_feed"};
const channel: Narrow = {kind: "channel", channel_id: 9};
const topic: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
const search_in_topic: Narrow = {
    kind: "filter",
    terms: [
        {operator: "channel", operand: 9, negated: false},
        {operator: "topic", operand: "lunch", negated: false},
        {operator: "search", operand: "tacos", negated: false},
    ],
};

describe("get_buddy_list_data", () => {
    it("lists users in one section, the current user first, then by presence and name", () => {
        const data = get_buddy_list_data(make_state(), combined_feed, "");
        expect(data).toEqual({
            hide_headers: true,
            is_channel_view: false,
            participants: [],
            users_matching_view: [],
            // Bots, muted users, deactivated users and users the
            // client does not know are left out.
            others: [11, 12, 8, 13, 14],
            counts: {participants: 0, users_matching_view: 0, others: 5},
        });
        expect(get_buddy_list_data(make_state(), undefined, "").others).toEqual([
            11, 12, 8, 13, 14,
        ]);
    });

    it("shows the current user as offline when they hide their presence", () => {
        const state = make_state();
        state.user_settings.presence_enabled = false;
        // Still first, as without a search.
        expect(get_buddy_list_data(state, combined_feed, "").others).toEqual([11, 12, 8, 13, 14]);
        expect(
            get_buddy_list_data(state, combined_feed, "iago, othello, king, aaron").others,
        ).toEqual([12, 8, 13, 11]);
    });

    it("splits a channel's subscribers from the others", () => {
        const data = get_buddy_list_data(make_state(), channel, "");
        expect(data).toMatchObject({
            hide_headers: false,
            is_channel_view: true,
            participants: [],
            users_matching_view: [11, 8, 14],
            others: [12, 13],
            counts: {participants: 0, users_matching_view: 3, others: 2},
        });
    });

    it("splits an archived channel's subscribers too", () => {
        const state = make_state({
            channels: {},
            archived_channels: {9: make_channel_info({stream_id: 9, is_archived: true})},
        });
        expect(get_buddy_list_data(state, channel, "")).toMatchObject({
            hide_headers: false,
            users_matching_view: [11, 8, 14],
            others: [12, 13],
        });
    });

    it("lists a topic's participants first", () => {
        const state = make_state({
            messages: {
                1: make_channel_message({id: 1, sender_id: 12}),
                2: make_channel_message({id: 2, sender_id: 8}),
                3: make_channel_message({id: 3, sender_id: 16}),
            },
            narrows: {
                "topic:9:lunch": {
                    message_ids: [1, 2, 3, 4],
                    found_oldest: true,
                    found_newest: true,
                    loading: false,
                    failed: false,
                },
            },
        });
        const data = get_buddy_list_data(state, topic, "");
        expect(data).toMatchObject({
            // Othello is a participant who is not subscribed.
            participants: [12, 8],
            users_matching_view: [11, 14],
            others: [13],
            counts: {participants: 2, users_matching_view: 2, others: 1},
        });
        // Not loaded yet.
        expect(get_buddy_list_data(state, {...topic, topic: "dinner"}, "").participants).toEqual(
            [],
        );
    });

    it("lists a direct message conversation's participants, even deactivated ones", () => {
        const data = get_buddy_list_data(make_state(), {kind: "dm", user_ids: [15, 13]}, "");
        expect(data).toMatchObject({
            hide_headers: false,
            is_channel_view: false,
            users_matching_view: [11, 13, 15],
            others: [12, 8, 14],
            counts: {participants: 0, users_matching_view: 3, others: 3},
        });
        const with_deleted = make_state();
        with_deleted.users[15]!.is_deleted = true;
        expect(
            get_buddy_list_data(with_deleted, {kind: "dm", user_ids: [15, 13]}, "")
                .users_matching_view,
        ).toEqual([11, 13]);
        const with_self = get_buddy_list_data(make_state(), {kind: "dm", user_ids: [11]}, "");
        expect(with_self.users_matching_view).toEqual([11]);
    });

    it("treats a search in a channel or conversation as a view of it", () => {
        const search: NarrowCanonicalTerm = {operator: "search", operand: "tacos", negated: false};
        const state = make_state({
            messages: {1: make_channel_message({id: 1, sender_id: 12})},
            narrows: {
                [narrow_key(search_in_topic)]: {
                    message_ids: [1],
                    found_oldest: true,
                    found_newest: true,
                    loading: false,
                    failed: false,
                },
            },
        });
        const in_channel = get_buddy_list_data(
            state,
            {kind: "filter", terms: [{operator: "channel", operand: 9, negated: false}, search]},
            "",
        );
        expect(in_channel).toMatchObject({
            is_channel_view: true,
            participants: [],
            users_matching_view: [11, 8, 14],
        });
        expect(get_buddy_list_data(state, search_in_topic, "")).toMatchObject({
            participants: [12],
            users_matching_view: [11, 8, 14],
        });
        const in_conversation = get_buddy_list_data(
            state,
            {kind: "filter", terms: [{operator: "dm", operand: [13], negated: false}, search]},
            "",
        );
        expect(in_conversation).toMatchObject({
            hide_headers: false,
            users_matching_view: [11, 13],
        });
        const everywhere = get_buddy_list_data(state, {kind: "filter", terms: [search]}, "");
        expect(everywhere.hide_headers).toBe(true);
    });

    it("lists offline users with unread direct messages before other offline users", () => {
        const state = make_state();
        // Only whether there are unread messages matters, not how
        // many, and only for offline users.
        state.unread_direct_message_counts = {8: 1, 14: 1, "8,13": 3};
        expect(get_buddy_list_data(state, combined_feed, "").others).toEqual([11, 12, 8, 14, 13]);
        state.unread_direct_message_counts = {14: 1, 13: 5};
        expect(get_buddy_list_data(state, combined_feed, "").others).toEqual([11, 12, 8, 13, 14]);
    });

    it("filters by name, keeping sections and counts", () => {
        const data = get_buddy_list_data(make_state(), channel, "  o ");
        expect(data).toMatchObject({
            users_matching_view: [],
            others: [12],
            counts: {participants: 0, users_matching_view: 3, others: 2},
        });
        expect(get_buddy_list_data(make_state(), channel, "co, ia").users_matching_view).toEqual([
            11, 14,
        ]);
        expect(get_buddy_list_data(make_state(), channel, "nobody").others).toEqual([]);
        // Bots and muted users never match.
        expect(get_buddy_list_data(make_state(), combined_feed, "bot, muted").others).toEqual([]);
    });

    it("lists a channel's subscribers not yet loaded as others", () => {
        const state = make_state({channel_subscribers: {}});
        expect(get_buddy_list_data(state, channel, "")).toMatchObject({
            users_matching_view: [],
            others: [11, 12, 8, 13, 14],
        });
    });
});

describe("get_buddy_list_data in big organizations", () => {
    // Users 1000 and up, with names that sort by id.
    function big_state(count: number, presences: Record<number, UserPresence>): AppState {
        const state = make_state({presences});
        for (let index = 0; index < count; index += 1) {
            const user_id = 1000 + index;
            state.users[user_id] = make_user({
                user_id,
                full_name: `User ${String(user_id)}`,
            });
        }
        return state;
    }

    it("lists only users with presence, the view's users and the current user", () => {
        const state = big_state(300, {8: idle, 1000: offline, 1001: active});
        state.channel_subscribers[9] = {status: "loaded", subscribed: {1002: true, 11: true}};
        expect(get_buddy_list_data(state, combined_feed, "").others).toEqual([11, 1001, 8, 1000]);
        expect(get_buddy_list_data(state, channel, "")).toMatchObject({
            users_matching_view: [11, 1002],
            others: [1001, 8, 1000],
            counts: {participants: 0, users_matching_view: 2, others: 303},
        });
        expect(get_buddy_list_data(state, {kind: "dm", user_ids: [1003]}, "")).toMatchObject({
            users_matching_view: [11, 1003],
        });
        // Someone who wrote to the user is always listed.
        state.unread_direct_message_counts = {1200: 2, 17: 1};
        expect(get_buddy_list_data(state, combined_feed, "").others).toEqual([
            11, 1001, 8, 1200, 1000,
        ]);
        // A search looks through every user.
        expect(get_buddy_list_data(state, combined_feed, "user 1299").others).toEqual([1299]);
    });

    it("leaves out the subscribers of big channels who are away", () => {
        const state = big_state(300, {});
        const subscribed = Object.fromEntries(
            Array.from({length: max_channel_size_to_show_all_subscribers + 1}, (_, index) => [
                1000 + index,
                true,
            ]),
        );
        state.channel_subscribers[9] = {status: "loaded", subscribed};
        expect(get_buddy_list_data(state, channel, "")).toMatchObject({
            users_matching_view: [],
            others: [11],
        });
    });

    it("shortens a long list to users recently active or in the view", () => {
        const presences: Record<number, UserPresence> = {1000: active, 1001: idle};
        for (let index = 2; index <= max_size_before_shrinking; index += 1) {
            presences[1000 + index] = offline;
        }
        const state = big_state(max_size_before_shrinking + 1, presences);
        state.channel_subscribers[9] = {status: "loaded", subscribed: {1005: true}};
        expect(get_buddy_list_data(state, combined_feed, "").others).toEqual([11, 1000, 1001]);
        state.unread_direct_message_counts = {1006: 1};
        expect(get_buddy_list_data(state, combined_feed, "").others).toEqual([
            11, 1000, 1001, 1006,
        ]);
        state.unread_direct_message_counts = {};
        expect(get_buddy_list_data(state, channel, "")).toMatchObject({
            users_matching_view: [1005],
            others: [11, 1000, 1001],
        });
        expect(
            get_buddy_list_data(state, {kind: "dm", user_ids: [1010]}, "").users_matching_view,
        ).toEqual([11, 1010]);
        expect(get_buddy_list_data(state, combined_feed, "user 1").others).toHaveLength(
            max_size_before_shrinking + 1,
        );
    });
});
