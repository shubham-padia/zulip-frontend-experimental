// Reads out the message that the keyboard selected in the feed. The
// feed's selection is not the browser's focus, so a screen reader
// says nothing of it by itself.

import {onCleanup} from "solid-js";

import type {AppState} from "../state/types.ts";

import {announce} from "./live_announcer.tsx";
import {message_announcement} from "./new_message_announcer.tsx";

// While a key is held down, only the message it stops at is read.
const SETTLE_MS = 250;

export function create_selection_announcer(
    state: AppState,
    selected_id: () => number | undefined,
): () => void {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let announced_id: number | undefined;
    onCleanup(() => {
        clearTimeout(timer);
    });
    return () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
            const message_id = selected_id();
            const message = message_id === undefined ? undefined : state.messages[message_id];
            if (message !== undefined && message_id !== announced_id) {
                announced_id = message_id;
                announce(message_announcement(message));
            }
        }, SETTLE_MS);
    };
}
