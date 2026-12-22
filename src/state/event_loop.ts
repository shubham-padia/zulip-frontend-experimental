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
    // Called when the connection's status changes, and again with
    // each new retry delay while it fails.
    on_status?: (status: ConnectionStatus) => void;
    // For tests.
    random?: () => number;
};

// How the loop is doing, as the web app's server_events.js reports
// it with its connection error banner.
export type ConnectionStatus =
    | {kind: "connected"}
    // Polls keep failing. The next try is in retry_delay_seconds,
    // rounded to whole seconds.
    | {kind: "failing"; retry_delay_seconds: number}
    // Registering a new event queue, and loading the state again.
    | {kind: "reloading"};

export type EventLoop = {
    // The queue to delete when the loop stops.
    queue_id: () => string;
    // Polls now, rather than at the end of the retry delay or of the
    // pending poll.
    retry_now: () => void;
    // As retry_now, when the connection may have been cut off for a
    // while: whatever request is pending may never get an answer.
    wake: () => void;
    // Registers a new queue and replaces the state, as after the
    // server dropped the queue.
    reload: () => void;
    // Stops polling until the next reload.
    pause: () => void;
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

// As the web app, which shows its connection error banner only
// after this many failures in a row, so that a short outage passes
// unnoticed.
export const FAILURES_BEFORE_REPORT = 8;

export function start_event_loop(options: EventLoopOptions): EventLoop {
    const controller = new AbortController();
    const signal = controller.signal;
    const random = options.random ?? Math.random;
    let queue = options.queue;
    // Why the user or the client cut short a poll or a retry delay.
    let interruption: "retry" | "wake" | "reload" | undefined;
    let interrupt_wait: (() => void) | undefined;
    let paused = false;
    let reported: ConnectionStatus["kind"] = "connected";

    function report(status: ConnectionStatus): void {
        if (status.kind === "connected" && reported === "connected") {
            return;
        }
        reported = status.kind;
        options.on_status?.(status);
    }

    function interrupt(reason: "retry" | "wake" | "reload"): void {
        // A reload also polls at once.
        if (interruption !== "reload") {
            interruption = reason;
        }
        interrupt_wait?.();
    }

    // Waits, until the loop stops or is interrupted.
    async function wait(seconds: number): Promise<void> {
        await new Promise<void>((resolve) => {
            const finish = (): void => {
                clearTimeout(timeout);
                signal.removeEventListener("abort", finish);
                interrupt_wait = undefined;
                resolve();
            };
            const timeout = setTimeout(finish, seconds * 1000);
            signal.addEventListener("abort", finish, {once: true});
            interrupt_wait = finish;
        });
    }

    async function poll(dont_block: boolean): Promise<"timeout" | undefined> {
        const poll_controller = new AbortController();
        const stop_poll = (): void => {
            poll_controller.abort();
        };
        signal.addEventListener("abort", stop_poll);
        interrupt_wait = stop_poll;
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
            interrupt_wait = undefined;
        }
    }

    // Registers a new queue. Only a wake cuts this short, to try
    // again on a new connection.
    async function register_queue(): Promise<EventQueue> {
        const register_controller = new AbortController();
        const stop_register = (): void => {
            register_controller.abort();
        };
        signal.addEventListener("abort", stop_register);
        interrupt_wait = () => {
            if (interruption === "wake") {
                stop_register();
            }
        };
        try {
            return await options.on_queue_lost(register_controller.signal);
        } finally {
            signal.removeEventListener("abort", stop_register);
            interrupt_wait = undefined;
        }
    }

    async function wait_while_paused(): Promise<void> {
        while (paused && !signal.aborted) {
            const {promise, resolve} = Promise.withResolvers<undefined>();
            interrupt_wait = () => {
                resolve(undefined);
            };
            signal.addEventListener("abort", interrupt_wait);
            await promise;
            signal.removeEventListener("abort", interrupt_wait);
            interrupt_wait = undefined;
        }
    }

    async function run(): Promise<void> {
        let failures = 0;
        let queue_lost = false;
        while (!signal.aborted) {
            await wait_while_paused();
            const woke = interruption === "wake";
            if (woke) {
                failures = 0;
            }
            if (interruption === "reload") {
                queue_lost = true;
            }
            interruption = undefined;
            try {
                if (queue_lost) {
                    report({kind: "reloading"});
                    queue = await register_queue();
                    queue_lost = false;
                    // A reload asked for meanwhile has happened.
                    interruption = undefined;
                    failures = 0;
                    report({kind: "connected"});
                }
                // After a failure or a wake, ask for an immediate
                // answer, to learn quickly whether the connection is
                // back.
                const result = await poll(failures > 0 || woke);
                if (result !== "timeout") {
                    failures = 0;
                    report({kind: "connected"});
                }
                continue;
            } catch (error) {
                if (signal.aborted) {
                    return;
                }
                if (interruption !== undefined) {
                    continue;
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
                if (failures >= FAILURES_BEFORE_REPORT) {
                    report({kind: "failing", retry_delay_seconds: Math.round(delay_seconds)});
                }
                await wait(delay_seconds);
            }
        }
    }

    return {
        queue_id: () => queue.queue_id,
        retry_now() {
            interrupt("retry");
        },
        wake() {
            interrupt("wake");
        },
        reload() {
            paused = false;
            interrupt("reload");
        },
        pause() {
            paused = true;
            interrupt("retry");
        },
        stop() {
            controller.abort();
        },
        done: run(),
    };
}
