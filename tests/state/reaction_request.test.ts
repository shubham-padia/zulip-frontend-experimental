// @vitest-environment jsdom

import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {send_reaction_request} from "../../src/state/reaction_request.ts";

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0);
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

function api_error(code: string, http_status: number, retry_after?: number): ApiError {
    return new ApiError({
        msg: "",
        code,
        http_status,
        ...(retry_after !== undefined && {retry_after}),
    });
}

// A request that fails with each error in turn, then succeeds.
function failing(errors: Error[]): ReturnType<typeof vi.fn<() => Promise<void>>> {
    return vi.fn(async () => {
        await Promise.resolve();
        const error = errors.shift();
        if (error !== undefined) {
            throw error;
        }
    });
}

it("retries a rate-limited request after the server's delay", async () => {
    const request = failing([api_error("RATE_LIMIT_HIT", 429, 3)]);
    const sending = send_reaction_request(request, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(2999);
    expect(request).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await sending;
    expect(request).toHaveBeenCalledTimes(2);
});

it("retries network drops and server errors with a slow backoff", async () => {
    const request = failing([new TypeError("Failed to fetch"), api_error("BAD_RESPONSE", 502)]);
    const sending = send_reaction_request(request, new AbortController().signal);
    // Half of 4^0 seconds, then half of 4^1.
    await vi.advanceTimersByTimeAsync(500);
    expect(request).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2000);
    await sending;
    expect(request).toHaveBeenCalledTimes(3);
});

it("gives up after five retries", async () => {
    const errors = Array.from({length: 6}, () => api_error("BAD_RESPONSE", 503));
    const request = failing(errors);
    vi.spyOn(Math, "random").mockReturnValue(1);
    const sending = send_reaction_request(request, new AbortController().signal);
    const result = expect(sending).rejects.toThrow(ApiError);
    await vi.advanceTimersByTimeAsync(600_000);
    await result;
    expect(request).toHaveBeenCalledTimes(6);
});

it("fails at once on other errors", async () => {
    const request = failing([api_error("BAD_REQUEST", 400)]);
    await expect(send_reaction_request(request, new AbortController().signal)).rejects.toThrow(
        ApiError,
    );
    expect(request).toHaveBeenCalledTimes(1);
});

it("stops waiting when the client stops", async () => {
    const controller = new AbortController();
    const request = failing([api_error("RATE_LIMIT_HIT", 429, 60)]);
    const sending = send_reaction_request(request, controller.signal);
    const result = expect(sending).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(10);
    controller.abort();
    await result;
    expect(request).toHaveBeenCalledTimes(1);
});
