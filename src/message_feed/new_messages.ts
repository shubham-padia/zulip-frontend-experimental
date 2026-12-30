import type {Accessor} from "solid-js";
import {createMemo, createSignal, untrack} from "solid-js";

import type {AppState} from "../state/types.ts";

export type NewMessages = {
    // Where they begin, once that is loaded.
    first_id: number | undefined;
    // In a conversation, with those that are yet to load.
    count: number;
};

// The messages that are new to the user since they opened a feed or
// last read it to its end: those that were unread when they came into
// the feed. They stay new while the user reads them, so that they can
// find their way back to the first one. A message that the user marks
// as unread later is not new.
export function create_new_messages(options: {
    state: Pick<AppState, "unread_message_ids">;
    message_ids: () => readonly number[];
    is_oldest_loaded: () => boolean;
    is_newest_loaded: () => boolean;
    // The user is looking at the feed's end, after this message, where
    // messages arrive.
    is_watched: (last_id: number) => boolean;
    // How many messages of the conversation are unread, loaded or not.
    // Undefined where the feed shows several conversations.
    unread_count: () => number | undefined;
    // Its first unread message, loaded or not.
    first_unread_id: () => number | undefined;
}): {
    new_messages: Accessor<NewMessages>;
    is_new: (message_id: number) => boolean;
    // For when the user takes back that they read these messages: those
    // that were new are so again.
    restore: (message_ids: readonly number[]) => void;
} {
    const is_unread = (message_id: number): boolean =>
        options.state.unread_message_ids[message_id] === true;
    const known_ids = new Set<number>();
    let new_ids = new Set<number>();
    // Those before the user read to the end.
    let earlier_new_ids: ReadonlySet<number> = new Set();
    const [restored, set_restored] = createSignal(0);
    let last_id = -Infinity;
    let was_newest_loaded = false;

    // Forgets messages that were deleted, moved away or muted, so that
    // the feed does not wait for the user to read them.
    function forget_gone(loaded_ids: readonly number[]): void {
        const first_loaded_id = options.is_oldest_loaded()
            ? -Infinity
            : (loaded_ids[0] ?? Infinity);
        const last_loaded_id = options.is_newest_loaded()
            ? Infinity
            : (loaded_ids.at(-1) ?? -Infinity);
        const loaded = new Set(loaded_ids);
        for (const message_id of new_ids) {
            if (
                message_id >= first_loaded_id &&
                message_id <= last_loaded_id &&
                !loaded.has(message_id)
            ) {
                new_ids.delete(message_id);
                known_ids.delete(message_id);
            }
        }
    }

    function note_loaded(loaded_ids: readonly number[]): void {
        forget_gone(loaded_ids);
        let arrived_ids = loaded_ids.filter(
            (message_id) => !known_ids.has(message_id) && is_unread(message_id),
        );
        const is_read_to_end = was_newest_loaded && [...new_ids].every((id) => !is_unread(id));
        if (is_read_to_end) {
            // The user reads the messages that arrive while they watch.
            if (options.is_watched(last_id)) {
                arrived_ids = arrived_ids.filter((message_id) => message_id < last_id);
            }
            if (arrived_ids.length > 0) {
                earlier_new_ids = new_ids;
                new_ids = new Set();
            }
        }
        for (const message_id of arrived_ids) {
            new_ids.add(message_id);
        }
        for (const message_id of loaded_ids) {
            known_ids.add(message_id);
        }
        last_id = loaded_ids.at(-1) ?? last_id;
        was_newest_loaded = options.is_newest_loaded();
    }

    // Whether new messages come before the loaded ones.
    function begins_above(first_loaded_id: number): boolean {
        if (options.is_oldest_loaded()) {
            return false;
        }
        if (options.unread_count() === undefined && new_ids.has(first_loaded_id)) {
            // Only a conversation can tell whether there are more above.
            return true;
        }
        const first_unread_id = options.first_unread_id();
        return (
            (first_unread_id !== undefined && first_unread_id < first_loaded_id) ||
            [...new_ids].some((message_id) => message_id < first_loaded_id)
        );
    }

    // How many messages of a conversation are new, beside those loaded
    // now: the ones that were loaded before, and those that are yet to
    // load.
    function count_elsewhere(loaded_ids: readonly number[], unread_count: number): number {
        const [first_loaded_id = Infinity] = loaded_ids;
        const last_loaded_id = loaded_ids.at(-1) ?? -Infinity;
        const read_before = [...new_ids].filter(
            (message_id) =>
                (message_id < first_loaded_id || message_id > last_loaded_id) &&
                !is_unread(message_id),
        ).length;
        const unread_loaded = loaded_ids.filter((message_id) => is_unread(message_id)).length;
        return read_before + Math.max(0, unread_count - unread_loaded);
    }

    // One memo: the feed's list reads what depends on it as it mounts,
    // and in a longer chain that would not be up to date yet.
    const new_messages = createMemo(
        (): NewMessages => {
            const loaded_ids = options.message_ids();
            const is_oldest_loaded = options.is_oldest_loaded();
            const is_newest_loaded = options.is_newest_loaded();
            restored();
            const has_all = is_oldest_loaded && is_newest_loaded;
            const unread_count = has_all ? undefined : options.unread_count();
            // Untracked, as a message stays new once it is read.
            return untrack(() => {
                note_loaded(loaded_ids);
                const loaded_new_ids = loaded_ids.filter((message_id) => new_ids.has(message_id));
                const [first_id] = loaded_new_ids;
                if (first_id === undefined || begins_above(loaded_ids[0]!)) {
                    return {first_id: undefined, count: 0};
                }
                const count =
                    loaded_new_ids.length +
                    (unread_count === undefined ? 0 : count_elsewhere(loaded_ids, unread_count));
                return {first_id, count};
            });
        },
        {equals: (a, b) => a.first_id === b.first_id && a.count === b.count},
    );
    return {
        new_messages,
        is_new: (message_id) => new_ids.has(message_id),
        restore(message_ids) {
            for (const message_id of message_ids) {
                if (earlier_new_ids.has(message_id)) {
                    new_ids.add(message_id);
                }
            }
            set_restored((count) => count + 1);
        },
    };
}
