// Fetches the messages that uploaded files are in, for the names of
// their conversations. The rows ask for theirs as they are drawn, and
// what is asked for at once goes into one request.

import {createSignal, onCleanup, untrack} from "solid-js";

import {retry_in_background} from "../../state/retry.ts";
import type {AppActions, AppState, Message} from "../../state/types.ts";

export type MessageLookup = {
    request: (message_ids: readonly number[]) => void;
    // The message, "loading", or undefined if the server does not show
    // it, or could not be asked. Reactive.
    find: (message_id: number) => Message | "loading" | undefined;
};

export function create_message_lookup(
    state: AppState,
    actions: Pick<AppActions, "load_messages">,
): MessageLookup {
    const requested = new Set<number>();
    let next_request: number[] = [];
    const [answered, set_answered] = createSignal<ReadonlySet<number>>(new Set());

    const closed = new AbortController();
    onCleanup(() => {
        closed.abort();
    });

    async function load(message_ids: number[]): Promise<void> {
        await actions.load_messages(message_ids);
        // A new event queue starts without them. They are asked for
        // again then, unlike those that the server does not show.
        for (const id of message_ids) {
            if (untrack(() => state.messages[id]) !== undefined) {
                requested.delete(id);
            }
        }
    }

    async function send_request(): Promise<void> {
        const message_ids = next_request;
        next_request = [];
        try {
            await load(message_ids);
        } catch (error) {
            // The rows show the messages' numbers meanwhile.
            void retry_in_background({
                first_error: error,
                request: async () => load(message_ids),
                is_wanted: () => true,
                signal: closed.signal,
            });
        }
        set_answered((ids) => new Set([...ids, ...message_ids]));
    }

    return {
        request(message_ids) {
            const missing = untrack(() =>
                message_ids.filter((id) => state.messages[id] === undefined && !requested.has(id)),
            );
            if (missing.length === 0) {
                return;
            }
            if (next_request.length === 0) {
                queueMicrotask(() => {
                    void send_request();
                });
            }
            for (const id of missing) {
                requested.add(id);
                next_request.push(id);
            }
        },
        find: (message_id) =>
            state.messages[message_id] ?? (answered().has(message_id) ? undefined : "loading"),
    };
}
