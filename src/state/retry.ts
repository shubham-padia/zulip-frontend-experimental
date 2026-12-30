// When to send a failed request again, following zulip/zulip's
// web/src/retry_backoff.ts (Apache-2.0).

import {ApiError} from "../api/client.ts";

// How long to wait after a number of failed attempts, with a jitter,
// as other clients may be waiting for the same server. Never sooner
// than a rate limit's retry-after. It ends at 45 to 90 seconds; a slower
// backoff, for a server that takes a while to come back, reaches that
// by the fourth attempt.
export function get_retry_backoff_seconds(
    error: unknown,
    attempts: number,
    slower_backoff = false,
): number {
    const backoff_scale = Math.min(slower_backoff ? 4 ** attempts : 2 ** ((attempts + 1) / 2), 90);
    const backoff_seconds = ((1 + Math.random()) / 2) * backoff_scale;
    if (is_rate_limit(error) && error.retry_after !== undefined) {
        return Math.max(backoff_seconds, error.retry_after + Math.random() * 0.5);
    }
    return backoff_seconds;
}

export function is_rate_limit(error: unknown): error is ApiError {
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
    options: {user_changes?: EventTarget; slower_backoff?: boolean} = {},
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
            get_retry_backoff_seconds(error, failures, options.slower_backoff) * 1000,
        );
        if (!is_rate_limit(error)) {
            window.addEventListener("online", finish, {signal: done.signal});
            options.user_changes?.addEventListener("change", finish, {signal: done.signal});
        }
        signal.addEventListener("abort", finish, {signal: done.signal});
    });
}

// Sends a request, and again as long as the server only says to wait,
// such as while many are sent one after another.
export async function send_when_allowed(
    request: () => Promise<void>,
    signal: AbortSignal,
): Promise<void> {
    for (;;) {
        try {
            await request();
            return;
        } catch (error) {
            if (!is_rate_limit(error) || signal.aborted) {
                throw error;
            }
            await wait_to_retry(error, 0, signal);
            signal.throwIfAborted();
        }
    }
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
