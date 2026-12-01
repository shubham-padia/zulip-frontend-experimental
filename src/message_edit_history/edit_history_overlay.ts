// Which message's edit history overlay is open, if any. As the web
// app's overlays, at most one is open at a time.

import {createSignal} from "solid-js";

const [edit_history_message_id, set_edit_history_message_id] = createSignal<number | undefined>(
    undefined,
);

export {edit_history_message_id};

export function open_edit_history(message_id: number): void {
    set_edit_history_message_id(message_id);
}

export function close_edit_history(): void {
    set_edit_history_message_id(undefined);
}
