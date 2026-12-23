import {describe, expect, it} from "vitest";

import {get_user_tooltip_data} from "../../src/tooltips/user_tooltip.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user} from "../fixtures/example_user.ts";

// Iago (11) is the current user.
const state = make_app_state({
    users: {
        11: make_user({user_id: 11, full_name: "Iago"}),
        12: make_user({user_id: 12, full_name: "Othello"}),
        13: make_user({user_id: 13, full_name: "Polonius", is_guest: true}),
        20: make_user({user_id: 20, full_name: "Welcome Bot", is_bot: true}),
        21: make_user({user_id: 21, full_name: "Old Bot", is_bot: true, is_active: false}),
        22: make_user({user_id: 22, full_name: "Cron Bot", is_bot: true, bot_owner_id: 12}),
    },
    user_status_texts: {12: "In a meeting"},
});
const options = {should_show_status: true, is_unsubscribed_participant: false, now: new Date()};

describe("get_user_tooltip_data", () => {
    it("names a group conversation's other participants", () => {
        expect(get_user_tooltip_data(state, [13, 11, 12], options)).toMatchObject({
            name: "Othello and Polonius (guest)",
            show_you: false,
            lines: [],
        });
    });

    it("marks the current user, not guests", () => {
        expect(get_user_tooltip_data(state, [11], options)).toMatchObject({
            name: "Iago",
            show_you: true,
        });
        expect(get_user_tooltip_data(state, [13], options)).toMatchObject({
            name: "Polonius",
            show_you: false,
        });
    });

    it("shows the status text only where asked", () => {
        expect(get_user_tooltip_data(state, [12], options).lines).toEqual([
            "In a meeting",
            "Not active in the last year",
        ]);
        expect(
            get_user_tooltip_data(state, [12], {...options, should_show_status: false}).lines,
        ).toEqual(["Not active in the last year"]);
    });

    it("shows bots without a last seen time", () => {
        expect(get_user_tooltip_data(state, [20], options)).toMatchObject({
            name: "Welcome Bot",
            lines: [],
            is_deactivated: false,
        });
        expect(get_user_tooltip_data(state, [21], options)).toMatchObject({
            name: "Old Bot",
            lines: ["This bot has been deactivated."],
            is_deactivated: true,
        });
    });

    it("names a bot's owner", () => {
        expect(get_user_tooltip_data(state, [22], options).lines).toEqual(["Owner: Othello"]);
    });

    it("names unknown users", () => {
        expect(get_user_tooltip_data(state, [99], options).name).toBe("Unknown user");
    });
});
