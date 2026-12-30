// The messages whose rows stay in the page when they are far from the
// screen, because they would forget what the user did in them: an
// audio player would stop, an opened spoiler or quote close, and a
// message that failed to send lose the focus as the user writes in it.

import type {Accessor} from "solid-js";
import {createSignal, onSettled} from "solid-js";

import {MESSAGE_ROW_SELECTOR, message_id_of_row} from "../message_actions/message_click.ts";

export function create_used_messages(
    get_feed: () => HTMLElement | undefined,
): Accessor<ReadonlySet<number>> {
    const [used, set_used] = createSignal<ReadonlySet<number>>(new Set());
    function note_use(event: Event): void {
        const {target} = event;
        if (!(target instanceof Element)) {
            return;
        }
        const row = target.closest<HTMLElement>(MESSAGE_ROW_SELECTOR);
        if (
            row === null ||
            (event.type !== "play" &&
                target.closest(".spoiler-header, .quote-source, .failed-message-card") === null)
        ) {
            return;
        }
        const message_id = message_id_of_row(row);
        set_used((current) =>
            current.has(message_id) ? current : new Set([...current, message_id]),
        );
    }
    onSettled(() => {
        const feed = get_feed();
        const events = ["play", "click", "keydown"];
        for (const type of events) {
            // Only capturing listeners get "play", which does not
            // bubble.
            feed?.addEventListener(type, note_use, true);
        }
        return () => {
            for (const type of events) {
                feed?.removeEventListener(type, note_use, true);
            }
        };
    });
    return used;
}
