// Marking a whole view as read from the strip above its messages, and
// taking that back.

import type {Accessor} from "solid-js";
import {createSignal} from "solid-js";

import type {Narrow} from "../narrow_url.ts";
import {pm_lookup_key_from_user_ids} from "../people.ts";
import {narrow_key} from "../state/narrow_key.ts";
import type {AppActions, AppState} from "../state/types.ts";
import type {ReadMessage} from "../state/unread.ts";
import {unread_entry, unread_messages_in_narrow, unread_place_of} from "../state/unread.ts";
import {num_unread_for_topic, shared_unread_counts} from "../state/unread_counts.ts";
import {is_topic_visible_in_home} from "../state/user_topics.ts";

// The ids of a view whose messages only the server can tell, once all
// of them are loaded.
function all_message_ids(state: AppState, narrow: Narrow): readonly number[] | undefined {
    const messages = state.narrows[narrow_key(narrow)];
    return messages?.found_oldest === true && messages.found_newest
        ? messages.message_ids
        : undefined;
}

// How many unread messages a view has, also those that are not loaded,
// or undefined where the client can't tell.
export function unread_count_in_view(state: AppState, narrow: Narrow): number | undefined {
    if (state.old_unreads_missing) {
        return undefined;
    }
    const counts = shared_unread_counts(state).counts;
    switch (narrow.kind) {
        case "combined_feed": {
            // Unlike the count in the sidebar, with the channels that the
            // user has left, whose messages the feed shows and marks too.
            let count = state.unread_direct_message_count;
            for (const [channel_id, topics] of counts().topics) {
                for (const [topic, topic_count] of topics) {
                    if (is_topic_visible_in_home(state, channel_id, topic)) {
                        count += topic_count;
                    }
                }
            }
            return count;
        }
        case "channel":
            return [...(counts().topics.get(narrow.channel_id)?.values() ?? [])].reduce(
                (total, count) => total + count,
                0,
            );
        case "topic":
            return num_unread_for_topic(counts(), narrow.channel_id, narrow.topic);
        case "dm":
            return (
                state.unread_direct_message_counts[
                    pm_lookup_key_from_user_ids(narrow.user_ids, state.current_user_id)
                ] ?? 0
            );
    }
    return all_message_ids(state, narrow)?.filter(
        (message_id) => state.unread_message_ids[message_id] === true,
    ).length;
}

// The view's unread messages, as the server marks them as read, or
// undefined where the client can't tell all of them.
function unread_messages_in_view(state: AppState, narrow: Narrow): ReadMessage[] | undefined {
    if (state.old_unreads_missing) {
        return undefined;
    }
    switch (narrow.kind) {
        case "combined_feed":
        case "channel":
        case "topic":
        case "dm":
            return unread_messages_in_narrow(state, narrow);
    }
    return all_message_ids(state, narrow)
        ?.filter((message_id) => state.unread_message_ids[message_id] === true)
        .map((id) => ({id, entry: unread_entry(state, id)}));
}

export type MarkedView = {
    // Undefined where the client can't tell all of them, which it then
    // can't mark as unread again either.
    messages: ReadMessage[] | undefined;
    // Settles once the server has marked them.
    done: Promise<boolean>;
};

export type ViewReading = {
    // What was marked as read a moment ago.
    marked: Accessor<MarkedView | undefined>;
    mark: () => void;
    undo: () => void;
    forget: () => void;
};

export function create_view_reading(options: {
    state: AppState;
    actions: Pick<AppActions, "mark_narrow_as_read" | "undo_mark_as_read">;
    narrow: Narrow;
    on_mark: () => void;
    // Before the messages are unread again, so that the feed doesn't
    // read them at once.
    on_undo: (message_ids: number[]) => void;
    on_mark_failed: (error: unknown) => void;
    on_undo_failed: (error: unknown) => void;
}): ViewReading {
    const {state, actions, narrow} = options;
    const [marked, set_marked] = createSignal<MarkedView | undefined>(undefined);

    // What waits for the server before it is unread again.
    let undoing: MarkedView | undefined;
    // Tells the messages that are deleted before the user undoes it from
    // those that were never loaded.
    let loaded_ids: ReadonlySet<number> = new Set();

    // The messages that are still there, where they are now.
    function remaining_messages(messages: readonly ReadMessage[]): ReadMessage[] {
        return messages
            .filter(
                ({id}) =>
                    state.messages[id] !== undefined ||
                    (!loaded_ids.has(id) && state.topics_of_deleted_messages[id] === undefined),
            )
            .map(({id, entry}) => {
                const message = state.messages[id];
                return message === undefined
                    ? {id, entry}
                    : {
                          id,
                          entry: {...entry, place: unread_place_of(message, state.current_user_id)},
                      };
            });
    }

    async function send_mark(): Promise<boolean> {
        try {
            await actions.mark_narrow_as_read(narrow);
            return true;
        } catch (error) {
            set_marked(undefined);
            options.on_mark_failed(error);
            return false;
        }
    }

    async function send_undo({messages, done}: MarkedView): Promise<void> {
        // The server applies changes in the order they come.
        if (messages === undefined || !(await done)) {
            return;
        }
        options.on_undo(messages.map(({id}) => id));
        try {
            // This shows them as unread at once.
            const sending = actions.undo_mark_as_read(remaining_messages(messages));
            set_marked(undefined);
            await sending;
        } catch (error) {
            options.on_undo_failed(error);
        }
    }

    return {
        marked,
        mark() {
            const messages = unread_messages_in_view(state, narrow);
            loaded_ids = new Set(
                messages?.map(({id}) => id).filter((id) => state.messages[id] !== undefined),
            );
            options.on_mark();
            set_marked({messages, done: send_mark()});
        },
        undo() {
            const last = marked();
            if (last !== undefined && last !== undoing) {
                undoing = last;
                void send_undo(last);
            }
        },
        forget() {
            if (marked() !== undoing) {
                set_marked(undefined);
            }
        },
    };
}
