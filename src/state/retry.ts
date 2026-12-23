// When to send a failed request again, following zulip/zulip's
// web/src/retry_backoff.ts (Apache-2.0).

import {ApiError} from "../api/client.ts";

// Like the web app's get_retry_backoff_seconds: an exponential
// backoff with jitter, starting at 0.7 to 1.4 seconds and reaching
// 45 to 90 seconds, but never sooner than a rate limit's retry-after.
export function retry_delay_seconds(
    error: unknown,
    failures: number,
    random: () => number,
): number {
    const backoff_scale = Math.min(2 ** ((failures + 1) / 2), 90);
    const backoff_seconds = ((1 + random()) / 2) * backoff_scale;
    if (error instanceof ApiError && error.http_status === 429 && error.retry_after !== undefined) {
        // Jitter, as other clients may be waiting on the same limit.
        return Math.max(backoff_seconds, error.retry_after + random() * 0.5);
    }
    return backoff_seconds;
}

function is_rate_limit(error: unknown): boolean {
    return error instanceof ApiError && error.http_status === 429;
}

// Whether the request may work later: the network failed, the server
// was restarting, or it limited the rate of requests. fetch() rejects
// with a TypeError when the network fails.
export function is_transient_error(error: unknown): boolean {
    return (
        error instanceof TypeError ||
        is_rate_limit(error) ||
        (error instanceof ApiError && error.http_status >= 500)
    );
}

// Waits before a request is sent again, until the browser says that
// the network is back, until the user's next change of the same kind,
// which user_changes tells with a "change" event, or until the signal
// aborts. A rate limit is waited out, whatever happens.
export async function wait_to_retry(
    error: unknown,
    failures: number,
    signal: AbortSignal,
    user_changes?: EventTarget,
): Promise<void> {
    if (signal.aborted) {
        return;
    }
    await new Promise<void>((resolve) => {
        const done = new AbortController();
        const finish = (): void => {
            clearTimeout(timeout);
            done.abort();
            resolve();
        };
        const timeout = setTimeout(
            finish,
            retry_delay_seconds(error, failures, Math.random) * 1000,
        );
        if (!is_rate_limit(error)) {
            window.addEventListener("online", finish, {signal: done.signal});
            user_changes?.addEventListener("change", finish, {signal: done.signal});
        }
        signal.addEventListener("abort", finish, {signal: done.signal});
    });
}

// Sends a request that failed again, until it works, fails for good,
// or its answer is no longer wanted.
export async function retry_in_background(options: {
    first_error: unknown;
    request: () => Promise<void>;
    is_wanted: () => boolean;
    signal: AbortSignal;
}): Promise<void> {
    let error = options.first_error;
    for (let failures = 0; is_transient_error(error); failures += 1) {
        await wait_to_retry(error, failures, options.signal);
        if (options.signal.aborted || !options.is_wanted()) {
            return;
        }
        try {
            await options.request();
            return;
        } catch (new_error) {
            error = new_error;
        }
    }
}
