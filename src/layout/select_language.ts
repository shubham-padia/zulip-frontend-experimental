// Whether the dialog where a spectator picks the app's language is
// open. The main menu opens it.

import type {Accessor} from "solid-js";
import {createSignal} from "solid-js";

const [is_open, set_open] = createSignal(false);

export const is_select_language_open: Accessor<boolean> = is_open;

export function open_select_language(): void {
    set_open(true);
}

export function close_select_language(): void {
    set_open(false);
}
