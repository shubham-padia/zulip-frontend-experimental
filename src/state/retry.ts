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
