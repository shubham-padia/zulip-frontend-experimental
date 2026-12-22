import {expect, it} from "vitest";

import {direct_message_label} from "../../src/message_feed/direct_message_recipients.ts";
import {make_app_state} from "../fixtures/app_state.ts";

it("names a conversation's other participants", () => {
    const state = make_app_state();
    const {current_user_id} = state;
    expect(direct_message_label([8, current_user_id], state)).toBe("You and King Hamlet");
    expect(direct_message_label([current_user_id], state)).toBe("Messages with yourself");
    state.users[8]!.is_guest = true;
    state.realm.realm_enable_guest_user_indicator = true;
    expect(direct_message_label([8, current_user_id], state)).toBe(
        "You and King Hamlet\u{A0}(guest)",
    );
});
