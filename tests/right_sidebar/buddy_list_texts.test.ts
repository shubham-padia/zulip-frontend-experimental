import {expect, it} from "vitest";

import type {BuddyListData} from "../../src/right_sidebar/buddy_data.ts";
import {
    all_subscribers_link,
    participants_text,
    users_matching_view_empty_message,
    users_matching_view_tooltip,
} from "../../src/right_sidebar/buddy_list_texts.ts";
import {ROLE_GUEST} from "../../src/user_roles.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_user} from "../fixtures/example_user.ts";

const state = make_app_state({
    channels: {9: make_channel({stream_id: 9, name: "Denmark", subscriber_count: 25})},
    unsubscribed_channels: {10: make_channel_info({stream_id: 10, name: "Rome"})},
});

it("counts a conversation's participants and a channel's subscribers", () => {
    expect(participants_text(1)).toBe("1 participant");
    expect(users_matching_view_tooltip(state, 3, undefined)).toBe("3 participants");
    expect(users_matching_view_tooltip(state, 1, 9)).toBe("1 other subscriber");
    expect(users_matching_view_tooltip(state, 3, 9)).toBe("3 other subscribers");
});

it("gives the server's count where the subscribers could not be loaded", () => {
    const failed = {
        ...state,
        channel_subscribers: {9: {status: "failed", subscribed: {}}},
    } as const;
    expect(users_matching_view_tooltip(failed, 0, 9)).toBe("25 total subscribers");
});

it("tells of a channel without other subscribers", () => {
    const data = (is_channel_view: boolean, participants: number): BuddyListData => ({
        hide_headers: false,
        is_channel_view,
        participants: [],
        users_matching_view: [],
        others: [],
        counts: {participants, users_matching_view: 0, others: 0},
    });
    expect(users_matching_view_empty_message(data(true, 0))).toBe("No subscribers.");
    expect(users_matching_view_empty_message(data(true, 2))).toBe("No other subscribers.");
    expect(users_matching_view_empty_message(data(false, 0))).toBeUndefined();
});

it("links to the subscribers of a channel whose settings the user may see", () => {
    expect(all_subscribers_link(state, 9)).toEqual({
        label: "View all subscribers",
        href: "#channels/9/Denmark/subscribers",
    });
    expect(all_subscribers_link(state, undefined)).toBeUndefined();
    expect(all_subscribers_link(state, 99)).toBeUndefined();
    const guest = {...state, users: {11: make_user({user_id: 11, role: ROLE_GUEST})}};
    expect(all_subscribers_link(guest, 9)).toBeDefined();
    expect(all_subscribers_link(guest, 10)).toBeUndefined();
});
