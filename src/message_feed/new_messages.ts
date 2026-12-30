import type {Accessor} from "solid-js";
import {createMemo, untrack} from "solid-js";

import type {AppState} from "../state/types.ts";

export type NewMessages = {
    // Where they begin.
    first_id: number | undefined;
    count: number;
};

// The messages that are new to the user since they opened a feed or
// last looked at its end: from the first unread one on. They stay new
// while the user reads them, so that they can find their way back.
export function create_new_messages(options: {
    state: Pick<AppState, "unread_message_ids">;
    message_ids: () => readonly number[];
    is_loaded: () => boolean;
    is_newest_loaded: () => boolean;
    // The view's unread messages, also those that are not loaded.
    unread_ids: () => Iterable<number>;
    // The user is looking at the feed's end, where messages arrive.
    is_watched: () => boolean;
}): Accessor<NewMessages> {
    const is_unread = (message_id: number): boolean =>
        options.state.unread_message_ids[message_id] === true;
    // Whether the messages before were all read.
    let caught_up = false;
    let from_id: number | undefined;
    let new_ids = new Set<number>();

    function start_from(message_id: number): void {
        // Further up, such as once older messages load, the ones below
        // stay new.
        if (from_id === undefined || message_id > from_id) {
            new_ids = new Set(options.is_newest_loaded() ? [] : options.unread_ids());
        }
        from_id = message_id;
    }

    // One memo: the feed's list reads what depends on it as it mounts,
    // and in a longer chain that would not be up to date yet.
    return createMemo(
        () => {
            const loaded_ids = options.message_ids();
            const reaches_newest = options.is_newest_loaded();
            const loaded = options.is_loaded();
            const unread_id = loaded_ids.find((message_id) => is_unread(message_id));
            // Untracked, as a message stays new once it is read.
            untrack(() => {
                if (unread_id === undefined) {
                    caught_up ||= loaded;
                } else if (!caught_up) {
                    start_from(from_id === undefined ? unread_id : Math.min(from_id, unread_id));
                } else if (!options.is_watched()) {
                    caught_up = false;
                    start_from(unread_id);
                }
                // The user reads a message that arrives while they watch.
                if (!caught_up && from_id !== undefined) {
                    for (const message_id of loaded_ids) {
                        if (message_id >= from_id && is_unread(message_id)) {
                            new_ids.add(message_id);
                        }
                    }
                }
            });
            // Without those that were deleted or moved away since.
            const loaded_new_ids = loaded_ids.filter((message_id) => new_ids.has(message_id));
            const last_id = loaded_ids.at(-1);
            let count = loaded_new_ids.length;
            if (!reaches_newest && last_id !== undefined) {
                for (const message_id of new_ids) {
                    count += message_id > last_id ? 1 : 0;
                }
            }
            return {first_id: loaded_new_ids[0], count};
        },
        {equals: (a, b) => a.first_id === b.first_id && a.count === b.count},
    );
}
