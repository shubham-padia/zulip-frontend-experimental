// @vitest-environment jsdom

import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {
    get_retry_backoff_seconds,
    send_when_allowed,
    wait_to_retry,
} from "../../src/state/retry.ts";

afterEach(() => {
    vi.restoreAllMocks();
});

describe("get_retry_backoff_seconds", () => {
    it("caps the backoff at 45 to 90 seconds", () => {
        vi.spyOn(Math, "random").mockReturnValue(0);
        expect(get_retry_backoff_seconds(new TypeError("x"), 20)).toBe(45);
        vi.spyOn(Math, "random").mockReturnValue(1);
        expect(get_retry_backoff_seconds(new TypeError("x"), 20)).toBe(90);
    });

    it("reaches the cap by the fourth attempt with the slower backoff", () => {
        vi.spyOn(Math, "random").mockReturnValue(1);
        const delays = [1, 2, 3, 4].map((attempts) =>
            get_retry_backoff_seconds(undefined, attempts, true),
        );
        expect(delays).toEqual([4, 16, 64, 90]);
    });

    it("keeps the backoff when it is longer than retry-after", () => {
        const error = new ApiError({
            msg: "",
            code: "RATE_LIMIT_HIT",
            http_status: 429,
            retry_after: 1,
        });
        vi.spyOn(Math, "random").mockReturnValue(0);
        expect(get_retry_backoff_seconds(error, 20)).toBe(45);
    });

    it("ignores retry-after outside a 429 response", () => {
        const error = new ApiError({
            msg: "",
            code: "BAD_REQUEST",
            http_status: 400,
            retry_after: 100,
        });
        vi.spyOn(Math, "random").mockReturnValue(0);
        expect(get_retry_backoff_seconds(error, 0)).toBeCloseTo(0.707);
    });
});

describe("wait_to_retry", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    function start_waiting(
        error: unknown,
        failures: number,
        changes: EventTarget,
    ): () => Promise<boolean> {
        let is_over = false;
        void (async () => {
            await wait_to_retry(error, failures, new AbortController().signal, {
                user_changes: changes,
            });
            is_over = true;
        })();
        return async () => {
            await vi.advanceTimersByTimeAsync(0);
            return is_over;
        };
    }

    it("ends as soon as the network is back, or the user changes something else", async () => {
        const changes = new EventTarget();
        for (const [target, name] of [
            [window, "online"],
            [changes, "change"],
        ] as const) {
            const is_over = start_waiting(new TypeError("x"), 20, changes);
            expect(await is_over()).toBe(false);
            target.dispatchEvent(new Event(name));
            expect(await is_over()).toBe(true);
        }
    });

    it("does not wait once it is aborted", async () => {
        await wait_to_retry(new TypeError("offline"), 20, AbortSignal.abort());
        expect(vi.getTimerCount()).toBe(0);
    });

    it("waits as long as a rate limit asks", async () => {
        const changes = new EventTarget();
        const error = new ApiError({
            msg: "",
            code: "RATE_LIMIT_HIT",
            http_status: 429,
            retry_after: 10,
        });
        const is_over = start_waiting(error, 0, changes);
        window.dispatchEvent(new Event("online"));
        changes.dispatchEvent(new Event("change"));
        expect(await is_over()).toBe(false);
        await vi.advanceTimersByTimeAsync(10_500);
        expect(await is_over()).toBe(true);
    });
});

describe("send_when_allowed", () => {
    const rate_limit = new ApiError({
        msg: "",
        code: "RATE_LIMIT_HIT",
        http_status: 429,
        retry_after: 2,
    });

    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("waits out a rate limit, and gives up on other errors", async () => {
        const request = vi.fn(async () => {
            await Promise.resolve();
        });
        request.mockRejectedValueOnce(rate_limit).mockRejectedValueOnce(rate_limit);
        const sent = send_when_allowed(request, new AbortController().signal);
        await vi.advanceTimersByTimeAsync(1900);
        expect(request).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(4000);
        await sent;
        expect(request).toHaveBeenCalledTimes(3);

        const error = new TypeError("Failed to fetch");
        request.mockRejectedValueOnce(error);
        await expect(send_when_allowed(request, new AbortController().signal)).rejects.toBe(error);
    });

    it("stops waiting once it is aborted", async () => {
        const request = vi.fn(async () => {
            await Promise.resolve();
            throw rate_limit;
        });
        const controller = new AbortController();
        const sent = expect(send_when_allowed(request, controller.signal)).rejects.toThrow();
        await vi.advanceTimersByTimeAsync(100);
        controller.abort();
        await sent;
        expect(request).toHaveBeenCalledTimes(1);
    });
});
