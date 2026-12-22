// Which message's edit history overlay is open, if any. As the web
// app's overlays, at most one is open at a time.

import {createSignal} from "solid-js";

import {asked_to_log_in} from "../login/login_prompt.ts";
import type {AppState} from "../state/types.ts";

const [edit_history_message_id, set_edit_history_message_id] = createSignal<number | undefined>(
    undefined,
);

export {edit_history_message_id};

export function open_edit_history(state: Pick<AppState, "is_spectator">, message_id: number): void {
    if (asked_to_log_in(state)) {
        return;
    }
    set_edit_history_message_id(message_id);
}

export function close_edit_history(): void {
    set_edit_history_message_id(undefined);
}
