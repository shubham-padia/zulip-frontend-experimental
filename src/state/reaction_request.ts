// Sending a reaction, as the web app's reactions.ts does: after a
// rate limit it waits as the server asks and tries again, and after
// a network drop or a server error it tries again up to five times,
// with a slow backoff, since a restarting server can take a while
// to come back. Other errors fail at once.

import {is_rate_limit, is_transient_error, wait_to_retry} from "./retry.ts";

const MAX_SEND_REACTION_RETRIES = 5;

// Runs the request until it succeeds, throwing the error that ends
// the retries. A stop through the signal throws its abort error.
export async function send_reaction_request(
    request: () => Promise<void>,
    signal: AbortSignal,
): Promise<void> {
    let attempt = 0;
    for (;;) {
        try {
            await request();
            return;
        } catch (error) {
            if (
                signal.aborted ||
                !is_transient_error(error) ||
                (!is_rate_limit(error) && attempt >= MAX_SEND_REACTION_RETRIES)
            ) {
                throw error;
            }
            await wait_to_retry(error, attempt, signal, {slower_backoff: true});
            signal.throwIfAborted();
            if (!is_rate_limit(error)) {
                attempt += 1;
            }
        }
    }
}
