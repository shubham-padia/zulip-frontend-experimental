import {describe, expect, it} from "vitest";

import {
    can_see_channel_people,
    channel_card_people,
} from "../../src/popovers/channel_card_people.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_info} from "../fixtures/example_channel.ts";
import {make_user} from "../fixtures/example_user.ts";

const me = 11;

function make_state(subscriber_ids: number[], fields: Partial<AppState> = {}): AppState {
    return make_app_state({
        current_user_id: me,
        users: {
            3: make_user({user_id: 3, full_name: "Iago Rossi"}),
            5: make_user({user_id: 5, full_name: "Zoe Park"}),
            7: make_user({user_id: 7, full_name: "Zoe Stern"}),
            [me]: make_user({user_id: me, full_name: "King Hamlet"}),
        },
        channel_subscribers: {
            1: {
                status: "loaded",
                subscribed: Object.fromEntries(subscriber_ids.map((id) => [id, true])),
            },
        },
        ...fields,
    });
}

function people(
    subscriber_ids: number[],
    options: {count?: number; muted_users?: AppState["muted_users"]} = {},
): {user_ids: number[]; text: string} {
    return channel_card_people(
        make_state(subscriber_ids, {muted_users: options.muted_users ?? {}}),
        make_channel_info({
            stream_id: 1,
            subscriber_count: options.count ?? subscriber_ids.length,
        }),
    );
}

describe("channel_card_people", () => {
    it("names two others, and counts the rest with the user", () => {
        expect(people([3, 5, 7, me], {count: 14})).toEqual({
            user_ids: [3, 5],
            text: "Iago, Zoe and 12 others",
        });
        expect(people([3, 5, me]).text).toBe("Iago, Zoe and 1 other");
    });

    it("names the user where nobody else is left to name", () => {
        expect(people([me])).toEqual({user_ids: [me], text: "You"});
        expect(people([3, me])).toEqual({user_ids: [me, 3], text: "You and Iago"});
    });

    it("names all of a few", () => {
        expect(people([3]).text).toBe("Iago");
        expect(people([3, 5]).text).toBe("Iago and Zoe");
    });

    it("writes out names with the same first word", () => {
        expect(people([5, 7]).text).toBe("Zoe Park and Zoe Stern");
    });

    it("marks guests where the organization asks for it", () => {
        const state = make_state([3, 5]);
        state.users[3]!.is_guest = true;
        const channel = make_channel_info({stream_id: 1, subscriber_count: 2});
        state.realm.realm_enable_guest_user_indicator = true;
        expect(channel_card_people(state, channel).text).toBe("Iago (guest) and Zoe");
        state.realm.realm_enable_guest_user_indicator = false;
        expect(channel_card_people(state, channel).text).toBe("Iago and Zoe");
    });

    it("counts someone muted among the others", () => {
        expect(people([3, 5, 7], {muted_users: {3: 1}})).toEqual({
            user_ids: [5, 7],
            text: "Zoe Park, Zoe Stern and 1 other",
        });
    });

    it("names nobody of a list that has not loaded, though someone joined", () => {
        const state = make_state([me]);
        state.channel_subscribers[1]!.status = "loading";
        const channel = make_channel_info({stream_id: 1, subscriber_count: 4});
        expect(channel_card_people(state, channel)).toEqual({user_ids: [], text: "4 subscribers"});
    });

    it("tells only how many there are where none can be named", () => {
        expect(people([])).toEqual({user_ids: [], text: "No subscribers"});
        expect(people([], {count: 12})).toEqual({user_ids: [], text: "12 subscribers"});
        expect(people([3], {muted_users: {3: 1}})).toEqual({
            user_ids: [],
            text: "1 subscriber",
        });
        // Not known, for lack of access.
        expect(
            channel_card_people(make_state([]), {
                ...make_channel_info({stream_id: 1}),
                subscriber_count: undefined,
            }).text,
        ).toBe("No subscribers");
    });
});

describe("can_see_channel_people", () => {
    it("is for those who may know who is in the channel", () => {
        const channel = make_channel_info({stream_id: 1});
        const private_channel = {...channel, invite_only: true};
        expect(can_see_channel_people(make_state([]), channel)).toBe(true);
        expect(can_see_channel_people(make_state([]), private_channel)).toBe(false);
        expect(can_see_channel_people(make_state([], {is_spectator: true}), channel)).toBe(false);
    });
});
