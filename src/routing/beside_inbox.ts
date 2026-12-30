// The conversation that is open beside the list of the Inbox. The
// address stays #inbox, so that going back leaves the Inbox, and what
// would otherwise be the address of the conversation is kept here.

import type {Accessor} from "solid-js";
import {createSignal} from "solid-js";

import {replace_hash} from "./history_entry.ts";
import {stay_in_view} from "./on_leave_view.ts";

const [link, set_link] = createSignal<string | undefined>(undefined);
// The same, at once, for logic that reads its own writes.
let current_link: string | undefined;

// The hash of the conversation's link. Reactive.
export const link_beside_inbox: Accessor<string | undefined> = link;

export function open_beside_inbox(hash: string): void {
    current_link = hash;
    set_link(hash);
}

export function close_beside_inbox(): void {
    if (current_link !== undefined) {
        current_link = undefined;
        set_link(undefined);
    }
}

export function is_open_beside_inbox(): boolean {
    return current_link !== undefined;
}

// The hash of the conversation on screen, or else of the view.
export function shown_view_hash(): string {
    return current_link ?? window.location.hash;
}

// Goes to where the conversation on screen is now, such as after its
// topic got another name.
export function follow_shown_view(hash: string, {replace}: {replace: boolean}): void {
    if (current_link !== undefined) {
        open_beside_inbox(hash);
        return;
    }
    if (replace) {
        replace_hash(hash);
    } else {
        window.location.assign(hash);
    }
    stay_in_view();
}

// Gives the conversation on screen a better link, without showing it
// anew.
export function replace_shown_link(hash: string): void {
    if (current_link === undefined) {
        window.history.replaceState(window.history.state, "", hash);
    } else {
        current_link = hash;
    }
}
