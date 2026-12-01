// Sending a reaction, as the web app's reactions.ts does: after a
// rate limit it waits as the server asks and tries again, and after
// a network drop or a server error it tries again up to five times,
// with a slow backoff, since a restarting server can take a while
// to come back. Other errors fail at once.

import {ApiError} from "../api/client.ts";

const MAX_SEND_REACTION_RETRIES = 5;

function is_rate_limit(error: unknown): error is ApiError & {retry_after: number} {
    return (
        error instanceof ApiError &&
        error.code === "RATE_LIMIT_HIT" &&
        error.retry_after !== undefined
    );
}

function is_transient(error: unknown): boolean {
    // fetch rejects with a TypeError when the network drops.
    return error instanceof ApiError ? error.http_status >= 500 : error instanceof TypeError;
}

// As the web app's get_retry_backoff_seconds with slower_backoff:
// 2 to 4 seconds first, reaching 45 to 90 seconds by the fourth try.
function backoff_seconds(attempt: number, random: () => number): number {
    return ((1 + random()) / 2) * Math.min(4 ** attempt, 90);
}

async function sleep(seconds: number, signal: AbortSignal): Promise<void> {
    await new Promise<void>((resolve) => {
        const on_abort = (): void => {
            clearTimeout(timeout);
            resolve();
        };
        const timeout = setTimeout(() => {
            signal.removeEventListener("abort", on_abort);
            resolve();
        }, seconds * 1000);
        signal.addEventListener("abort", on_abort, {once: true});
    });
}

// Runs the request until it succeeds, throwing the error that ends
// the retries. A stop through the signal throws its abort error.
export async function send_reaction_request(
    request: () => Promise<void>,
    signal: AbortSignal,
    random: () => number = Math.random,
): Promise<void> {
    let attempt = 0;
    for (;;) {
        try {
            await request();
            return;
        } catch (error) {
            if (signal.aborted) {
                throw error;
            }
            if (is_rate_limit(error)) {
                // Jitter, as other clients may wait on the same limit.
                await sleep(error.retry_after + random() * 0.5, signal);
            } else if (is_transient(error) && attempt < MAX_SEND_REACTION_RETRIES) {
                await sleep(backoff_seconds(attempt, random), signal);
                attempt += 1;
            } else {
                throw error;
            }
            signal.throwIfAborted();
        }
    }
}
