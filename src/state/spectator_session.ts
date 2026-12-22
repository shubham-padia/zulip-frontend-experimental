// The session of a spectator: someone who is not signed in, at an
// organization with web-public channels. As in the web app, the
// server sends spectators no events, so what they see is as of the
// time that it loaded.

import {createStore} from "solid-js";

import type {Account} from "../api/client.ts";
import {watch_session} from "../api/client.ts";
import type {RegisterResponse} from "../api/register.ts";
import {close_login_prompt, open_login_prompt} from "../login/login_prompt.ts";
import {guard_spectator_hash} from "../routing/spectator_hash.ts";
import {apply_settings_events} from "../settings/settings_data.ts";
import {load_spectator_settings} from "../storage/spectator_settings_storage.ts";

import {create_actions} from "./actions.ts";
import type {AppContextValue} from "./app_context.ts";
import {build_initial_state} from "./initial_state.ts";
import type {AppState} from "./types.ts";

export function start_spectator_session(options: {
    csrf_token: string;
    response: RegisterResponse;
    // Aborts when the session ends.
    signal: AbortSignal;
    on_log_in: () => void;
}): AppContextValue {
    const {response, signal} = options;
    const account: Account = {csrf_token: options.csrf_token, is_spectator: true};
    const [state, set_state] = createStore<AppState>(build_initial_state(response));

    set_state((draft) => {
        apply_settings_events(
            draft.settings_data,
            Object.entries(load_spectator_settings()).map(([property, value]) => ({
                type: "user_settings",
                op: "update",
                property,
                value,
            })),
        );
    });

    const actions = create_actions({
        account,
        state,
        update(change) {
            set_state((draft) => {
                change(draft);
            });
        },
        signal,
        // Only sending a message uses it, which takes an account.
        queue_id: () => "",
        max_message_id: () => response.max_message_id,
        on_log_out: options.on_log_in,
        on_log_in: options.on_log_in,
    });

    // As the web app's channel.ts, whatever the server refuses to do
    // without an account asks the user to log in.
    watch_session(account, () => {
        if (!signal.aborted) {
            open_login_prompt();
        }
    });
    guard_spectator_hash(state, signal);
    // Someone may log in from another tab.
    signal.addEventListener("abort", close_login_prompt, {once: true});

    return {
        state,
        actions,
        account,
        // No new messages come.
        on_received_messages: () => () => undefined,
        connection: {
            status: () => ({kind: "connected"}),
            retry_now: () => undefined,
            reload_pending: () => false,
            reload: () => undefined,
        },
    };
}
