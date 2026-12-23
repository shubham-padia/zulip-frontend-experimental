import {createMemo, untrack} from "solid-js";

import type {AppState} from "../state/types.ts";

// Where the messages begin that are new to the user since they opened
// a feed or last looked at its end: the first unread one. It stays
// there while they read, so that they can find their way back to it.
export function create_first_new_message(options: {
    state: Pick<AppState, "unread_message_ids">;
    message_ids: () => readonly number[];
    is_loaded: () => boolean;
    // The user is looking at the feed's end, where messages arrive.
    is_watched: () => boolean;
}): () => number | undefined {
    const first_unread_id = createMemo(() =>
        options
            .message_ids()
            .find((message_id) => options.state.unread_message_ids[message_id] === true),
    );
    // Whether the messages before were all read.
    let caught_up = false;
    return createMemo<number | undefined>((previous) => {
        const unread_id = first_unread_id();
        const loaded = options.is_loaded();
        if (unread_id === undefined) {
            caught_up ||= loaded;
            return previous;
        }
        if (caught_up) {
            // The user reads a message that arrives while they watch.
            if (untrack(options.is_watched)) {
                return previous;
            }
            caught_up = false;
            return unread_id;
        }
        return previous === undefined ? unread_id : Math.min(previous, unread_id);
    });
}
