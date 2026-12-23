// What the data layer's actions work with, and what they offer the
// session besides what the UI uses.

import type {Account} from "../api/client.ts";
import type {ServerEvent} from "../api/server_events.ts";

import type {AppActions, AppState} from "./types.ts";

export type ActionContext = {
    account: Account;
    // The store, for reading.
    state: AppState;
    // Applies a change to the store.
    update: (change: (draft: AppState) => void) => void;
    // Aborts every request when the session stops.
    signal: AbortSignal;
    // The current event queue, for local echo.
    queue_id: () => string;
    // Asks for events on a new connection.
    restart_events: () => void;
    // The highest message id the server reported at register.
    max_message_id: () => number;
    on_log_out: () => void;
    on_log_in: () => void;
};

export type DataActions = AppActions & {
    // Fetches the narrow on screen again, around the message being
    // read, after carry_over kept it.
    refresh_shown_narrow: (reading_id: number | undefined) => Promise<void>;
    // Events have come, and the state is about to show them.
    note_events: (events: readonly ServerEvent[]) => void;
    // As the web app's has_newer_read_flag_change: the events without
    // what the user has changed again since, which the server has yet
    // to be told.
    without_outdated_read_flags: (events: ServerEvent[]) => ServerEvent[];
    // The event of a message sent from here has come, with the
    // local id that the message was sent with.
    note_delivered: (local_id: number, message_id: number) => void;
    // Puts into a new state, which is about to replace the current
    // one, what the server does not have yet: messages being sent or
    // whose send failed, and messages read here. The narrow on screen
    // stays too, until refresh_shown_narrow.
    carry_over: (new_state: AppState) => void;
    // Fetches again the newest messages of a loaded narrow that may
    // miss some, keeping what it shows until the response arrives.
    refresh_narrow: (key: string) => Promise<void>;
    // Fetches the newest messages the user received, of any narrow,
    // so that new narrows can show them at once.
    preload_messages: () => Promise<void>;
    // Settles once the first narrow's fetch has settled, or after a
    // few seconds if no narrow is fetched.
    wait_for_first_narrow: () => Promise<void>;
};
