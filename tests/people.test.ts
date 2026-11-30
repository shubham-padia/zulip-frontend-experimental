import {expect, it} from "vitest";

import {get_recipient_names, is_conversation_with_self} from "../src/people.ts";

import {make_app_state, make_user} from "./fixtures/app_state.ts";

const state = make_app_state();
state.users[13] = make_user({user_id: 13, full_name: "aaron"});

it("names the other participants, sorted as Zulip sorts", () => {
    expect(get_recipient_names([12, 11, 8, 13], state)).toEqual([
        "aaron",
        "King Hamlet",
        "Othello, the Moor of Venice",
    ]);
});

it("names the current user in a conversation with themselves", () => {
    expect(get_recipient_names([11], state)).toEqual(["Iago"]);
    expect(is_conversation_with_self([11], state)).toBe(true);
    expect(is_conversation_with_self([8, 11], state)).toBe(false);
    expect(is_conversation_with_self([], state)).toBe(false);
});

it("names users the client does not know", () => {
    expect(get_recipient_names([99, 8], state)).toEqual(["King Hamlet", "Unknown user"]);
});
