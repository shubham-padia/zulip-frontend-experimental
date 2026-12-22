import {describe, expect, it} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {retry_delay_seconds} from "../../src/state/retry.ts";

describe("retry_delay_seconds", () => {
    it("caps the backoff at 45 to 90 seconds", () => {
        expect(retry_delay_seconds(new TypeError("x"), 20, () => 0)).toBe(45);
        expect(retry_delay_seconds(new TypeError("x"), 20, () => 1)).toBe(90);
    });

    it("keeps the backoff when it is longer than retry-after", () => {
        const error = new ApiError({
            msg: "",
            code: "RATE_LIMIT_HIT",
            http_status: 429,
            retry_after: 1,
        });
        expect(retry_delay_seconds(error, 20, () => 0)).toBe(45);
    });

    it("ignores retry-after outside a 429 response", () => {
        const error = new ApiError({
            msg: "",
            code: "BAD_REQUEST",
            http_status: 400,
            retry_after: 100,
        });
        expect(retry_delay_seconds(error, 0, () => 0)).toBeCloseTo(0.707);
    });
});
