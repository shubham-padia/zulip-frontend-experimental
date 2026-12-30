import {describe, expect, it} from "vitest";

import {first_subscribers} from "../../src/channels/first_subscribers.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user} from "../fixtures/example_user.ts";

const users = {
    3: make_user({user_id: 3}),
    5: make_user({user_id: 5}),
    8: make_user({user_id: 8, is_active: false}),
    9: make_user({user_id: 9}),
};

function make_state(subscribed: Record<number, true>): ReturnType<typeof make_app_state> {
    return make_app_state({
        current_user_id: 9,
        users,
        channel_subscribers: {1: {status: "loaded", subscribed}},
    });
}

describe("first_subscribers", () => {
    it("puts the current user first, and stops at the count", () => {
        const state = make_state({3: true, 5: true, 9: true});
        expect(first_subscribers(state, 1, 10)).toEqual([9, 3, 5]);
        expect(first_subscribers(state, 1, 2)).toEqual([9, 3]);
    });

    it("leaves out who left, and who the user can't see", () => {
        expect(first_subscribers(make_state({3: true, 8: true, 77: true}), 1, 10)).toEqual([3]);
    });

    it("has nobody before the subscribers load", () => {
        expect(first_subscribers(make_state({3: true}), 2, 10)).toEqual([]);
    });
});
