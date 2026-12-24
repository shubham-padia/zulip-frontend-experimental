import {describe, expect, it} from "vitest";

import {absolute_time, relative_time_string} from "../src/dates.ts";

describe("absolute_time", () => {
    it("follows the setting for 24-hour time, and names another year", () => {
        const now = new Date(2026, 5, 15, 12, 0);
        const this_year = new Date(2026, 0, 2, 13, 5).getTime() / 1000;
        const last_year = new Date(2025, 0, 2, 13, 5).getTime() / 1000;
        expect(absolute_time(this_year, now, false)).toBe("Jan 2, 1:05 PM");
        expect(absolute_time(this_year, now, true)).toBe("Jan 2, 13:05");
        expect(absolute_time(last_year, now, true)).toBe("Jan 2, 2025, 13:05");
    });
});

describe("relative_time_string", () => {
    const now = new Date(2026, 5, 15, 12, 0);
    const ago = (minutes: number): number => now.getTime() / 1000 - minutes * 60;

    it("says how long ago, as the web app does", () => {
        expect(relative_time_string(ago(1), now)).toBe("Just now");
        expect(relative_time_string(ago(5), now)).toBe("5 minutes ago");
        expect(relative_time_string(ago(5), now, "short")).toBe("5 min ago");
        expect(relative_time_string(ago(61), now)).toBe("An hour ago");
        expect(relative_time_string(ago(5 * 60), now)).toBe("5 hours ago");
        expect(relative_time_string(ago(25 * 60), now)).toBe("Yesterday");
        expect(relative_time_string(ago(10 * 24 * 60), now)).toBe("10 days ago");
    });

    it("gives the date of what is older", () => {
        expect(relative_time_string(new Date(2026, 0, 2).getTime() / 1000, now)).toBe("Jan 2");
        expect(relative_time_string(new Date(2024, 0, 2).getTime() / 1000, now)).toBe(
            "Jan 2, 2024",
        );
    });

    // As relative_time_string_from_date in zulip/zulip's
    // web/tests/timerender.test.cjs (Apache-2.0).
    it.each([
        [new Date(2016, 1, 29, 23, 0), "An hour ago"],
        [new Date(2016, 1, 29, 4, 30), "20 hours ago"],
        // 24 hours are a day, also where February has 29 days.
        [new Date(2016, 1, 29, 0, 30), "Yesterday"],
        [new Date(2016, 1, 28, 0, 30), "2 days ago"],
        [new Date(2015, 11, 31, 0, 30), "61 days ago"],
        [new Date(2015, 4, 6, 0, 30), "May 6, 2015"],
        [new Date(2015, 2, 1, 0, 30), "Mar 1, 2015"],
    ])("counts from just after midnight: %s", (date, expected) => {
        expect(relative_time_string(date.getTime() / 1000, new Date(2016, 2, 1, 0, 30))).toBe(
            expected,
        );
    });

    it.each([
        [2, "Just now"],
        [30, "30 minutes ago"],
        [12 * 60, "12 hours ago"],
        [24 * 60, "Yesterday"],
    ])("counts from just before midnight: %i minutes", (minutes, expected) => {
        const late = new Date(2016, 4, 2, 23, 30);
        expect(relative_time_string(late.getTime() / 1000 - minutes * 60, late)).toBe(expected);
    });
});
