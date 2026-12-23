import {describe, expect, it} from "vitest";

import {relative_time_string} from "../src/dates.ts";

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
});
