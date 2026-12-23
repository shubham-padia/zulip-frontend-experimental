import {createSignal, createStore, flush, reconcile} from "solid-js";

import {fetch_signed_in_user_id} from "../api/browser_session.ts";
import {ApiError, report_session_lost, watch_session} from "../api/client.ts";
import type {Account} from "../api/client.ts";
import {create_drafts, delete_draft, edit_draft} from "../api/drafts.ts";
import type {RegisterResponse} from "../api/register.ts";
import {UnsupportedServerError, register} from "../api/register.ts";
import {delete_queue} from "../api/server_events.ts";
import {compose_drafts, drafts_storage_key} from "../compose/compose_drafts.ts";
import {compose_controller} from "../compose/compose_state.ts";
import {start_draft_sync} from "../drafts/draft_sync.ts";
import {leave_for_page, reload_page} from "../leave_page.ts";
import {message_edits} from "../message_actions/message_edits.ts";
import {feed_selection} from "../message_feed/message_selection.ts";
import {apply_settings_events} from "../settings/settings_data.ts";

import {create_actions} from "./actions.ts";
import {start_activity} from "./activity.ts";
import type {AppContextValue} from "./app_context.ts";
import {is_app_outdated} from "./app_update.ts";
import type {ConnectionStatus, EventQueue} from "./event_loop.ts";
import {start_event_loop} from "./event_loop.ts";
import {apply_events, new_event_effects} from "./events.ts";
import {build_initial_state} from "./initial_state.ts";
import {moves_of, notify_messages_moved} from "./message_moves.ts";
import {renew_session} from "./session_renewal.ts";
import {start_spectator_session} from "./spectator_session.ts";
import type {AppState} from "./types.ts";
import {create_typing_expiry} from "./typing.ts";
import {watch_for_wake} from "./wake_detector.ts";

export type Session = {
    context: AppContextValue;
    // Settles once the user stays in the app, rather than going to
    // the terms of service that they have yet to accept.
    terms_accepted: Promise<undefined>;
    // Stops the event loop, aborts pending requests and deletes the
    // event queue. Settles once the queue is deleted, or could not
    // be.
    stop: () => Promise<void>;
};

export type SessionOptions = {
    // Whether to show what anyone may see if nobody is signed in.
    // Without it, that counts as being signed out.
    may_spectate?: boolean;
    // Called when the session can no longer continue, with the session
    // stopped: the user logs out, an owner deactivates the
    // organization, or the browser is no longer signed in as this
    // user; or a spectator asks to log in.
    on_end: (reason: "log_out" | "log_in" | "session_lost" | "realm_deactivated") => void;
};

// How long logging out waits for the server to delete the event queue,
// which it also does by itself later.
const DELETE_QUEUE_TIMEOUT_MS = 3000;

// Undefined if nobody is signed in.
function queue_of(response: RegisterResponse): EventQueue | undefined {
    const {queue_id, last_event_id} = response;
    if (queue_id === null || last_event_id === undefined) {
        return undefined;
    }
    return {
        queue_id,
        last_event_id,
        longpoll_timeout_seconds: response.event_queue_longpoll_timeout_seconds,
    };
}

// Runs a request nobody waits for. Its failure is harmless: a queue
// expires on its own, topics are fetched again with the next narrow
// of their channel, and a narrow that failed to load records it, so
// its feed offers to try again, and a feed shown later loads it
// again.
function run_in_background(task: () => Promise<unknown>): void {
    void (async () => {
        try {
            await task();
        } catch {
            // See above.
        }
    })();
}

// The browser is signed out, and the server answered with what anyone
// may see.
function signed_out_error(account: Account): ApiError {
    report_session_lost(account);
    return new ApiError({msg: "Not logged in", code: "UNAUTHORIZED", http_status: 401});
}

function start_spectating(
    account: Account,
    options: SessionOptions,
    response: RegisterResponse,
): Session {
    const controller = new AbortController();
    return {
        context: start_spectator_session({
            csrf_token: account.csrf_token,
            response,
            signal: controller.signal,
            on_log_in() {
                controller.abort();
                options.on_end("log_in");
            },
        }),
        terms_accepted: Promise.resolve(undefined),
        async stop() {
            controller.abort();
            await Promise.resolve();
        },
    };
}

// Registers an event queue, unless the caller has done so and passes
// the response, builds the state from it, and starts applying events.
// If nobody is signed in, and the organization has web-public
// channels, the session may be a spectator's.
export async function start_session(
    account: Account,
    options: SessionOptions,
    registering: Promise<RegisterResponse> = register(account),
): Promise<Session> {
    // A failed register rejects, with an ApiError whose http_status
    // is 401 when the browser is not signed in, or with an
    // UnsupportedServerError when the server is too old.
    let response: RegisterResponse;
    try {
        response = await registering;
    } catch (error) {
        if (error instanceof UnsupportedServerError) {
            const {queue_id} = error;
            if (queue_id !== null) {
                run_in_background(async () => delete_queue(account, queue_id));
            }
        }
        throw error;
    }
    const first_queue = queue_of(response);
    if (first_queue === undefined) {
        if (options.may_spectate !== true) {
            throw signed_out_error(account);
        }
        return start_spectating(account, options, response);
    }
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

    const received_messages_listeners = new Set<(message_ids: number[]) => void>();

    // Aborts the requests of actions when the session stops.
    const controller = new AbortController();

    async function free_queue(): Promise<void> {
        try {
            await delete_queue(account, loop.queue_id(), {
                signal: AbortSignal.timeout(DELETE_QUEUE_TIMEOUT_MS),
            });
        } catch {
            // The queue expires on its own.
        }
    }

    // Stops the event loop, aborts pending requests and deletes the
    // queue. Safe to call in any state, more than once, and after
    // on_end.
    let stopping: Promise<void> | undefined;
    let logging_out = false;
    async function stop(): Promise<void> {
        stopping ??= stop_all();
        await stopping;
    }
    async function stop_all(): Promise<void> {
        if (!logging_out) {
            compose_controller(state).save_for_next_session();
        }
        loop.stop();
        draft_sync.stop();
        controller.abort();
        typing_expiry.stop();
        // Free the server's queue now rather than at its timeout.
        await free_queue();
    }

    const actions = create_actions({
        account,
        state,
        update,
        signal: controller.signal,
        queue_id: () => loop.queue_id(),
        restart_events() {
            loop.wake();
        },
        max_message_id: () => max_message_id,
        on_log_out() {
            logging_out = true;
            void stop();
            options.on_end("log_out");
        },
        // Someone is already logged in.
        /* v8 ignore next -- @preserve never called */
        on_log_in: () => undefined,
    });

    watch_session(account, () => {
        if (stopping === undefined) {
            void stop();
            options.on_end("session_lost");
        }
    });

    start_activity({account, state, update, signal: controller.signal});
    // As the web app, which loads more history only once the first
    // narrow has loaded, so that the preload does not slow it down.
    run_in_background(async () => {
        await actions.wait_for_first_narrow();
        await actions.preload_messages();
    });
    const {promise: terms_accepted, resolve: on_terms_accepted} =
        Promise.withResolvers<undefined>();
    run_in_background(async () => {
        await actions.wait_for_first_narrow();
        const opened_terms = await renew_session({
            user_id: state.current_user_id,
            server_generation: response.server_generation,
            signal: controller.signal,
            open_page: leave_for_page,
            on_page_params(page_params) {
                update((draft) => {
                    draft.page_params = page_params;
                });
            },
        });
        if (!opened_terms) {
            on_terms_accepted(undefined);
        }
    });

    const typing_expiry = create_typing_expiry({state, update});

    const draft_sync = start_draft_sync({
        drafts: compose_drafts(state),
        api: {
            create: async (drafts) => create_drafts(account, drafts, controller.signal),
            edit: async (server_id, draft) =>
                edit_draft(account, server_id, draft, controller.signal),
            delete: async (server_id) => delete_draft(account, server_id, controller.signal),
        },
        lock_name: `${drafts_storage_key(state.current_user_id)}.sync`,
    });
    draft_sync.on_register(response.user_settings.enable_drafts_synchronization, response.drafts);
    compose_controller(state).restore_from_last_session();

    const [connection_status, set_connection_status] = createSignal<ConnectionStatus>({
        kind: "connected",
    });
    const [reload_pending, set_reload_pending] = createSignal(false);
    // Whether the client, rather than the server, dropped the queue.
    let reloading_by_choice = false;

    // Loads the new version of the app, with the draft the user had
    // open. The browser's history entry keeps the message.
    function reload_app(): void {
        compose_controller(state).save_for_next_session();
        set_connection_status({kind: "reloading", is_update: true});
        reload_page();
    }

    // A new page would lose an edit the user has not finished.
    async function should_load_new_app(): Promise<boolean> {
        return !message_edits(state).has_unfinished() && is_app_outdated(controller.signal);
    }

    async function reload(): Promise<void> {
        if (await should_load_new_app()) {
            reload_app();
            return;
        }
        reloading_by_choice = true;
        loop.reload();
    }

    const loop = start_event_loop({
        account,
        queue: first_queue,
        on_events(events, raw_events) {
            if (events.some((event) => event.type === "realm" && event.op === "deactivated")) {
                void stop();
                options.on_end("realm_deactivated");
                return;
            }
            let effects = new_event_effects();
            actions.note_events(events);
            // Views that follow moved messages read where they were.
            const moves = moves_of(events);
            notify_messages_moved(moves);
            for (const move of moves) {
                compose_controller(state).follow_move(move);
            }
            update((draft) => {
                effects = apply_events(draft, actions.without_outdated_read_flags(events));
                apply_settings_events(draft.settings_data, raw_events);
            });
            if (effects.feature_level_changed || effects.reload_requested === "when_idle") {
                set_reload_pending(true);
            }
            if (effects.reload_requested === "at_once") {
                void reload();
            }
            // Each poll is applied as one batch, readable at once.
            flush();
            for (const event of events) {
                if (event.type === "message" && event.local_message_id !== undefined) {
                    actions.note_delivered(
                        Number.parseFloat(event.local_message_id),
                        event.message.id,
                    );
                }
            }
            typing_expiry.note_events(
                events.filter(
                    (event) => event.type === "typing" || event.type === "typing_edit_message",
                ),
            );
            draft_sync.on_events(events, state.user_settings.enable_drafts_synchronization);
            for (const channel_id of effects.stale_topic_channel_ids) {
                run_in_background(async () => actions.refresh_topics(channel_id));
            }
            for (const key of effects.emptied_dm_conversations) {
                run_in_background(async () => actions.find_dm_conversation(key));
            }
            for (const key of effects.stale_narrow_keys) {
                run_in_background(async () => actions.refresh_narrow(key));
            }
            for (const [key, message_ids] of effects.narrow_match_checks) {
                run_in_background(async () => actions.check_narrow_matches(key, [...message_ids]));
            }
            if (effects.received_message_ids.length > 0) {
                for (const listener of received_messages_listeners) {
                    listener(effects.received_message_ids);
                }
            }
        },
        async on_queue_lost(signal) {
            const old_queue_id = loop.queue_id();
            const new_response = await register(account, signal);
            const new_queue = queue_of(new_response);
            if (new_queue === undefined) {
                throw signed_out_error(account);
            }
            set_reload_pending(false);
            if (reloading_by_choice) {
                reloading_by_choice = false;
                run_in_background(async () => delete_queue(account, old_queue_id));
            } else {
                // The server may have been upgraded meanwhile.
                run_in_background(async () => {
                    if (await is_app_outdated(controller.signal)) {
                        set_reload_pending(true);
                    }
                });
            }
            max_message_id = new_response.max_message_id;
            // Events may have been missed, so the state is replaced.
            // Like the web app, which reloads the page, the client
            // fetches again only the narrow on screen, around the
            // message being read, and other narrows when they open.
            const new_state = build_initial_state(new_response);
            actions.carry_over(new_state);
            update((draft) => {
                reconcile(new_state, null)(draft);
            });
            // The new state shows nobody typing.
            typing_expiry.stop();
            run_in_background(async () => {
                try {
                    await actions.refresh_shown_narrow(feed_selection(state).current_id());
                } finally {
                    await actions.preload_messages();
                }
            });
            draft_sync.on_register(
                new_response.user_settings.enable_drafts_synchronization,
                new_response.drafts,
            );
            return new_queue;
        },
        on_status(status) {
            set_connection_status(
                status.kind === "reloading" && reloading_by_choice
                    ? {...status, is_update: true}
                    : status,
            );
        },
    });

    watch_for_wake(loop.wake, controller.signal);

    // As the web app, frees the queue when the user leaves the page.
    // While the queue exists, the server takes the user to be here,
    // and holds back email and mobile notifications.
    window.addEventListener(
        "pagehide",
        () => {
            loop.pause();
            run_in_background(async () =>
                delete_queue(account, loop.queue_id(), {keepalive: true}),
            );
        },
        {signal: controller.signal},
    );
    // The browser may show the page again as it was, with its Back
    // button.
    window.addEventListener(
        "pageshow",
        (event) => {
            if (event.persisted) {
                loop.reload();
            }
        },
        {signal: controller.signal},
    );

    // An upgrade removes the old version's files, so a part of the app
    // that loads when it is first used can be gone. Vite reports it.
    window.addEventListener(
        "vite:preloadError",
        () => {
            run_in_background(async () => {
                if (await should_load_new_app()) {
                    reload_app();
                }
            });
        },
        {signal: controller.signal},
    );

    // Another client, such as the web app, may have signed in as
    // someone else in this browser since the user last looked.
    document.addEventListener(
        "visibilitychange",
        () => {
            if (document.visibilityState === "visible") {
                run_in_background(async () => {
                    const user_id = await fetch_signed_in_user_id(account);
                    if (user_id !== state.current_user_id) {
                        report_session_lost(account);
                    }
                });
            }
        },
        {signal: controller.signal},
    );

    const connection = {
        status: connection_status,
        retry_now: loop.retry_now,
        reload_pending,
        reload() {
            void reload();
        },
    };

    return {
        context: {
            state,
            actions,
            account,
            on_received_messages(listener) {
                received_messages_listeners.add(listener);
                return () => {
                    received_messages_listeners.delete(listener);
                };
            },
            connection,
        },
        terms_accepted,
        stop,
    };
}
