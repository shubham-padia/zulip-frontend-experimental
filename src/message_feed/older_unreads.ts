// The server's unread data misses the oldest unread messages of a user
// with very many of them. As zulip/zulip's web/src/message_view.ts
// (Apache-2.0), a conversation then asks the server for its first
// unread message, and if that is further up than where it opened,
// offers to go there, and marks nothing as read until the user has
// seen it.

import type {Accessor} from "solid-js";
import {createSignal, onSettled, untrack} from "solid-js";

import {is_conversation_view} from "../narrow_place.ts";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";

export type OlderUnreads = {
    // The first unread message, while the user has not seen it.
    first_unread_id: Accessor<number | undefined>;
    clear: () => void;
};

export function create_older_unreads(options: {
    narrow: Accessor<Narrow>;
    // The message the view opened at, or undefined for the newest one.
    opened_at_id: number | undefined;
    // Whether a link opened the view at that message, rather than the
    // first unread one.
    at_message: boolean;
    is_on_screen: (message_id: number) => boolean;
}): OlderUnreads {
    const {state, actions} = use_app();
    const [first_unread_id, set_first_unread_id] = createSignal<number | undefined>(undefined);
    let disposed = false;

    async function check(): Promise<void> {
        const narrow = untrack(options.narrow);
        if (
            !state.old_unreads_missing ||
            state.is_spectator ||
            options.at_message ||
            !is_conversation_view(narrow)
        ) {
            return;
        }
        let message_id;
        try {
            message_id = await actions.find_message_id(narrow, {anchor: "first_unread"});
        } catch {
            // The view still shows the unread messages it knows of.
            return;
        }
        if (
            !disposed &&
            message_id !== undefined &&
            (options.opened_at_id === undefined || message_id < options.opened_at_id) &&
            !options.is_on_screen(message_id)
        ) {
            set_first_unread_id(message_id);
        }
    }

    onSettled(() => {
        void check();
        return () => {
            disposed = true;
        };
    });

    return {
        first_unread_id,
        clear() {
            set_first_unread_id(undefined);
        },
    };
}
