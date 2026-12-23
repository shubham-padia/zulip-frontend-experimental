import {describe, expect, it} from "vitest";

import {last_active_timestamp, presence_status, set_presences} from "../../src/state/presence.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user} from "../fixtures/example_user.ts";

// The fixture's offline threshold is 140 seconds.
describe("presence_status", () => {
    const state = make_app_state({
        presences: {
            8: {active_timestamp: 900, idle_timestamp: 900, server_timestamp: 1000},
            12: {active_timestamp: 700, idle_timestamp: 950, server_timestamp: 1000},
            13: {active_timestamp: 700, idle_timestamp: 800, server_timestamp: 1000},
            14: {active_timestamp: undefined, idle_timestamp: undefined, server_timestamp: 1000},
        },
    });

    it("follows the age of the newest active or idle time", () => {
        expect(presence_status(state, 8)).toBe("active");
        expect(presence_status(state, 12)).toBe("idle");
        expect(presence_status(state, 13)).toBe("offline");
        expect(presence_status(state, 14)).toBe("offline");
        expect(presence_status(state, 99)).toBe("offline");
    });

    it("shows the current user as active, unless they hide their presence", () => {
        expect(presence_status(state, 11)).toBe("active");
        expect(
            presence_status(
                {...state, user_settings: {...state.user_settings, presence_enabled: false}},
                11,
            ),
        ).toBe("offline");
    });
});

describe("set_presences", () => {
    it("ages users missing from the update from the new server time", () => {
        const state = make_app_state({
            presences: {
                8: {active_timestamp: 900, idle_timestamp: 900, server_timestamp: 1000},
                12: {active_timestamp: 950, idle_timestamp: 950, server_timestamp: 1000},
                13: {active_timestamp: 10, idle_timestamp: 10, server_timestamp: 1000},
            },
        });
        set_presences(state, {"12": {active_timestamp: 1050, idle_timestamp: 1050}}, 1100, 7);
        expect(state.presence_last_update_id).toBe(7);
        expect(state.presences).toEqual({
            8: {active_timestamp: 900, idle_timestamp: 900, server_timestamp: 1100},
            12: {active_timestamp: 1050, idle_timestamp: 1050, server_timestamp: 1100},
            // Already offline, so left alone.
            13: {active_timestamp: 10, idle_timestamp: 10, server_timestamp: 1000},
        });
        expect(presence_status(state, 8)).toBe("offline");
        expect(presence_status(state, 12)).toBe("active");
    });
});

// As Zulip's presence tests of last_active_date.
describe("last_active_timestamp", () => {
    const state = make_app_state({
        users: {
            13: make_user({user_id: 13, date_joined: "1970-01-01T00:12:30Z"}),
            14: make_user({user_id: 14, date_joined: ""}),
        },
        presences: {
            8: {active_timestamp: 900, idle_timestamp: 950, server_timestamp: 1000},
            12: {active_timestamp: 700, idle_timestamp: 950, server_timestamp: 1000},
            13: {active_timestamp: 700, idle_timestamp: 800, server_timestamp: 1000},
            14: {active_timestamp: undefined, idle_timestamp: 800, server_timestamp: 1000},
        },
    });

    it("is the last activity, and for idle users when they were last idle", () => {
        expect(last_active_timestamp(state, 8)).toBe(900);
        expect(last_active_timestamp(state, 12)).toBe(950);
    });

    it("counts offline users from when they joined, but not from an idle client", () => {
        expect(last_active_timestamp(state, 13)).toBe(750);
        expect(last_active_timestamp(state, 14)).toBeUndefined();
        expect(last_active_timestamp(state, 99)).toBeUndefined();
    });
});
