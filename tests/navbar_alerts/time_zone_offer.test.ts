import {afterEach, describe, expect, it, vi} from "vitest";

import {
    are_time_zones_on_same_clock,
    offered_time_zone,
} from "../../src/navbar_alerts/time_zone_offer.ts";
import {make_app_state} from "../fixtures/app_state.ts";

const winter = new Date("2026-01-15T12:00:00Z");
const summer = new Date("2026-07-15T12:00:00Z");

afterEach(() => {
    vi.restoreAllMocks();
});

// As Zulip's timerender tests of the same function.
describe("are_time_zones_on_same_clock", () => {
    it("compares what the clocks show now", () => {
        const same = are_time_zones_on_same_clock;
        expect(same("Asia/Kolkata", "Asia/Calcutta", winter)).toBe(true);
        expect(same("Europe/London", "Africa/Abidjan", winter)).toBe(true);
        expect(same("Europe/London", "Africa/Abidjan", summer)).toBe(false);
        expect(same("Not/A_zone", "Not/A_zone", winter)).toBe(true);
        expect(same("Asia/Kolkata", "", winter)).toBe(false);
        expect(same("Asia/Kolkata", "Not/A_zone", winter)).toBe(false);
    });

    it("does not hide other errors", () => {
        vi.spyOn(Date.prototype, "toLocaleString").mockImplementation(() => {
            throw new TypeError("unexpected");
        });
        expect(() => are_time_zones_on_same_clock("Asia/Kolkata", "UTC", winter)).toThrow(
            "unexpected",
        );
    });
});

describe("offered_time_zone", () => {
    const offer = (settings: Record<string, unknown>, is_spectator = false): string | undefined => {
        const options = new Intl.DateTimeFormat().resolvedOptions();
        vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
            ...options,
            timeZone: "Asia/Kolkata",
        });
        return offered_time_zone(
            make_app_state({
                is_spectator,
                settings_data: {
                    user_settings: {web_suggest_update_timezone: true, ...settings},
                },
            }),
            winter.getTime(),
        );
    };

    it("is the computer's, where the user has another", () => {
        expect(offer({timezone: "America/New_York"})).toBe("Asia/Kolkata");
        expect(offer({timezone: ""})).toBe("Asia/Kolkata");
        expect(offer({timezone: "Asia/Calcutta"})).toBeUndefined();
    });

    it("is none for those who do not want it, and spectators", () => {
        const timezone = "America/New_York";
        expect(offer({timezone, web_suggest_update_timezone: false})).toBeUndefined();
        expect(offer({})).toBeUndefined();
        expect(offer({timezone}, true)).toBeUndefined();
    });
});
