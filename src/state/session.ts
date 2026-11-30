import {createStore, flush, reconcile} from "solid-js";

import type {RegisterResponse} from "../api/register.ts";
import {register} from "../api/register.ts";
import {delete_queue} from "../api/server_events.ts";

import {create_actions} from "./actions.ts";
import type {AppContextValue} from "./app_context.ts";
import type {EventQueue} from "./event_loop.ts";
import {start_event_loop} from "./event_loop.ts";
import {apply_events} from "./events.ts";
import {build_initial_state} from "./initial_state.ts";
import type {Account, AppState} from "./types.ts";

export type Session = {
    context: AppContextValue;
    // Stops the event loop and pending requests.
    stop: () => void;
};

export type SessionOptions = {
    // Called when the session can no longer continue, such as when
    // the API key stops working or the user logs out.
    on_end: (reason: "log_out" | "unauthorized") => void;
};

// Servers before feature level 74 do not send the timeout, and
// clients used 90 seconds.
const default_longpoll_timeout_seconds = 90;

function queue_of(response: RegisterResponse): EventQueue {
    return {
        queue_id: response.queue_id,
        last_event_id: response.last_event_id,
        longpoll_timeout_seconds:
            response.event_queue_longpoll_timeout_seconds ?? default_longpoll_timeout_seconds,
    };
}

// Runs a request nobody waits for. Its failure is harmless: a queue
// expires on its own, topics are fetched again with the next narrow
// of their channel, and a narrow that failed to load is loaded again
// when shown.
function run_in_background(task: () => Promise<unknown>): void {
    void (async () => {
        try {
            await task();
        } catch {
            // See above.
        }
    })();
}

// Registers an event queue, builds the state from the response, and
// starts applying events.
export async function start_session(account: Account, options: SessionOptions): Promise<Session> {
    // A failed register rejects, with an ApiError whose http_status
    // is 401 when the API key no longer works.
    const response = await register(account);
    let max_message_id = response.max_message_id;

    const [state, set_state] = createStore<AppState>(build_initial_state(response));
    // Writes become readable at the next microtask. Actions don't
    // flush, since a component may call them while Solid runs a
    // computation, where flush() is not allowed.
    function update(change: (draft: AppState) => void): void {
        set_state((draft) => {
            change(draft);
        });
    }

    // Safe to call in any state, more than once, and after on_end.
    let stopped = false;
    function stop(): void {
        if (stopped) {
            return;
        }
        stopped = true;
        loop.stop();
        // Free the server's queue now rather than at its timeout.
        run_in_background(async () => delete_queue(account, loop.queue_id()));
    }

    const actions = create_actions({
        account,
        state,
        update,
        queue_id: () => loop.queue_id(),
        max_message_id: () => max_message_id,
        on_log_out() {
            stop();
            options.on_end("log_out");
        },
    });

    const loop = start_event_loop({
        account,
        queue: queue_of(response),
        on_events(events) {
            let stale_topic_channel_ids = new Set<number>();
            update((draft) => {
                stale_topic_channel_ids = apply_events(draft, events).stale_topic_channel_ids;
            });
            // Each poll is applied as one batch, readable at once.
            flush();
            for (const channel_id of stale_topic_channel_ids) {
                run_in_background(async () => actions.refresh_topics(channel_id));
            }
        },
        async on_queue_lost(signal) {
            const new_response = await register(account, signal);
            max_message_id = new_response.max_message_id;
            // Events may have been missed, so the loaded messages are
            // replaced, and the loaded narrows fetched again.
            const loaded_keys = Object.keys(state.narrows);
            const new_state = build_initial_state(new_response);
            for (const key of loaded_keys) {
                new_state.narrows[key] = {
                    message_ids: [],
                    found_oldest: false,
                    found_newest: false,
                    loading: true,
                };
            }
            update((draft) => {
                reconcile(new_state, null)(draft);
            });
            run_in_background(async () => actions.reload_narrows(loaded_keys));
            return queue_of(new_response);
        },
        on_unauthorized() {
            stopped = true;
            options.on_end("unauthorized");
        },
    });

    return {context: {state, actions}, stop};
}
