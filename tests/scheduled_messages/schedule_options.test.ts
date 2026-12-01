import {describe, expect, it} from "vitest";

import {
    custom_time_choice,
    datetime_local_value,
} from "../../src/scheduled_messages/schedule_options.tsx";

describe("custom times", () => {
    const now = new Date(2026, 11, 1, 8, 0, 30);

    it("writes a local time for a datetime-local input", () => {
        expect(datetime_local_value(new Date(2026, 0, 2, 3, 4))).toBe("2026-01-02T03:04");
        expect(datetime_local_value(now)).toBe("2026-12-01T08:00");
    });

    it("takes the input's time, no sooner than 5 minutes ahead", () => {
        expect(custom_time_choice("2026-12-01T16:00", now)).toEqual({
            timestamp: new Date(2026, 11, 1, 16).getTime() / 1000,
            below_minimum: false,
        });
        expect(custom_time_choice("2026-12-01T08:02", now)).toEqual({
            timestamp: now.getTime() / 1000 + 5 * 60,
            below_minimum: true,
        });
        expect(custom_time_choice("", now)).toBeUndefined();
        expect(custom_time_choice("soon", now)).toBeUndefined();
    });
});
