import {describe, expect, it} from "vitest";

import {custom_time_choice} from "../../src/scheduled_messages/schedule_options.tsx";

describe("custom times", () => {
    const now = new Date(2026, 11, 1, 8, 0, 30);

    it("takes the picked time, no sooner than 5 minutes ahead", () => {
        expect(custom_time_choice(new Date(2026, 11, 1, 16), now)).toEqual({
            timestamp: new Date(2026, 11, 1, 16).getTime() / 1000,
            below_minimum: false,
        });
        expect(custom_time_choice(new Date(2026, 11, 1, 8, 2), now)).toEqual({
            timestamp: now.getTime() / 1000 + 5 * 60,
            below_minimum: true,
        });
    });
});
