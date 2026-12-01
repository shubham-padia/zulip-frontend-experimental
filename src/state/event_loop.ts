// The long-polling loop on GET /events, following zulip/zulip's
// web/src/server_events.js and retry_backoff.ts (Apache-2.0). See
// https://zulip.readthedocs.io/en/latest/subsystems/events-system.html.

import {ApiError} from "../api/client.ts";
import type {Account} from "../api/client.ts";
import type {ServerEvent} from "../api/server_events.ts";
import {get_events} from "../api/server_events.ts";

export type EventQueue = {
    queue_id: string;
    last_event_id: number;
    // How long a poll may take before the client gives up on it.
    longpoll_timeout_seconds: number;
};

export type EventLoopOptions = {
    account: Account;
    queue: EventQueue;
    // Applies one poll's events, all at once.
    on_events: (events: ServerEvent[], raw_events: Record<string, unknown>[]) => void;
    // Registers a new queue after the server dropped ours, and
    // replaces the state with the new register response.
    on_queue_lost: (signal: AbortSignal) => Promise<EventQueue>;
    // The account's credentials stopped working.
    on_unauthorized: () => void;
    // For tests.
    random?: () => number;
};

export type EventLoop = {
    // The queue to delete when the loop stops.
    queue_id: () => string;
    stop: () => void;
    // Settles when the loop has stopped.
    done: Promise<void>;
};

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

export function start_event_loop(options: EventLoopOptions): EventLoop {
    const controller = new AbortController();
    const signal = controller.signal;
    const random = options.random ?? Math.random;
    let queue = options.queue;

    async function poll(dont_block: boolean): Promise<"timeout" | undefined> {
        const poll_controller = new AbortController();
        const stop_poll = (): void => {
            poll_controller.abort();
        };
        signal.addEventListener("abort", stop_poll);
        let timed_out = false;
        const timeout = setTimeout(() => {
            timed_out = true;
            poll_controller.abort();
        }, queue.longpoll_timeout_seconds * 1000);
        try {
            const batch = await get_events({
                account: options.account,
                queue_id: queue.queue_id,
                last_event_id: queue.last_event_id,
                dont_block,
                signal: poll_controller.signal,
            });
            if (batch.last_event_id !== undefined) {
                queue.last_event_id = Math.max(queue.last_event_id, batch.last_event_id);
            }
            if (batch.raw_events.length > 0) {
                options.on_events(batch.events, batch.raw_events);
            }
            return undefined;
        } catch (error) {
            if (timed_out && !signal.aborted) {
                return "timeout";
            }
            throw error;
        } finally {
            clearTimeout(timeout);
            signal.removeEventListener("abort", stop_poll);
        }
    }

    async function run(): Promise<void> {
        let failures = 0;
        let queue_lost = false;
        while (!signal.aborted) {
            try {
                if (queue_lost) {
                    queue = await options.on_queue_lost(signal);
                    queue_lost = false;
                }
                // After a failure, ask for an immediate answer, to
                // learn quickly whether the connection is back.
                const result = await poll(failures > 0);
                if (result !== "timeout") {
                    failures = 0;
                }
                continue;
            } catch (error) {
                if (signal.aborted) {
                    return;
                }
                if (error instanceof ApiError && error.http_status === 401) {
                    options.on_unauthorized();
                    return;
                }
                if (error instanceof ApiError && error.code === "BAD_EVENT_QUEUE_ID") {
                    // The server garbage-collected our queue, usually
                    // after the client was offline; register again now.
                    queue_lost = true;
                    failures = 0;
                    continue;
                }
                const delay_seconds = retry_delay_seconds(error, failures, random);
                failures += 1;
                await sleep(delay_seconds, signal);
            }
        }
    }

    return {
        queue_id: () => queue.queue_id,
        stop() {
            controller.abort();
        },
        done: run(),
    };
}
