// Loads the messages that Recent conversations shows, as the web app's
// recent_view_ui.ts and message_fetch.ts (Apache-2.0).

import {untrack} from "solid-js";

import type {ActionContext} from "./action_types.ts";
import type {MessageStore} from "./message_store.ts";
import type {AppActions, Message} from "./types.ts";

// Messages that Recent conversations fetches in its first request, and
// in each one after it, as the web app's recent_view_ui.ts and
// message_fetch.ts.
const recent_view_initial_batch_size = 1000;
const recent_view_more_batch_size = 2000;
// As in the web app, the first history is of the last 180 days, but at
// least 9,000 messages and at most 25,000.
const recent_view_min_initial_history_size = 9000;
const recent_view_max_initial_history_size = 25_000;
const recent_view_initial_history_seconds = 180 * 24 * 60 * 60;
// What each "Load more" fetches at least.
const recent_view_load_more_size = 25_000;
// As the web app's catch_up_backfill_delay, not to reach rate limits.
const recent_view_batch_delay_ms = 150;

export function create_recent_view_fetch(
    context: ActionContext,
    {fetch_messages, store_messages}: MessageStore,
): Pick<AppActions, "load_recent_view_history" | "load_more_recent_view_history"> {
    const {state, update} = context;

    // Fetches Recent conversations' history over all conversations, older
    // than what was fetched before, in batches that show as they arrive,
    // until there is enough, by the number of messages and the oldest
    // one. The messages go to the store only, as no feed shows this
    // narrow.
    async function fetch_recent_view_history(
        is_enough: (num_fetched: number, oldest: Pick<Message, "id" | "timestamp">) => boolean,
    ): Promise<void> {
        update((draft) => {
            draft.recent_view_history.status = "loading";
        });
        let oldest_message_id = untrack(() => state.recent_view_history.oldest_message_id);
        let num_fetched = 0;
        try {
            for (;;) {
                if (num_fetched > 0) {
                    await new Promise((resolve) => {
                        setTimeout(resolve, recent_view_batch_delay_ms);
                    });
                }
                const response = await fetch_messages({
                    narrow: [],
                    anchor: oldest_message_id ?? "newest",
                    num_before:
                        oldest_message_id === undefined
                            ? recent_view_initial_batch_size
                            : recent_view_more_batch_size,
                    num_after: 0,
                });
                num_fetched += response.messages.length;
                const oldest = Math.min(
                    response.messages[0]?.id ?? Infinity,
                    oldest_message_id ?? Infinity,
                );
                oldest_message_id = Number.isFinite(oldest) ? oldest : undefined;
                update((draft) => {
                    store_messages(draft, response);
                    if (Number.isFinite(oldest)) {
                        draft.recent_view_history.oldest_message_id = oldest;
                    }
                    draft.recent_view_history.found_oldest = response.found_oldest;
                });
                const oldest_message = response.messages[0];
                if (
                    response.found_oldest ||
                    oldest_message === undefined ||
                    is_enough(num_fetched, oldest_message)
                ) {
                    break;
                }
            }
            update((draft) => {
                draft.recent_view_history.status = "loaded";
            });
        } catch (error) {
            update((draft) => {
                draft.recent_view_history.status = "failed";
            });
            throw error;
        }
    }

    return {
        async load_recent_view_history() {
            // Untracked: the view asks for this from an effect that
            // follows only the status it needs.
            const {status, oldest_message_id} = untrack(() => ({...state.recent_view_history}));
            if (status === "loading" || oldest_message_id !== undefined || status === "loaded") {
                return;
            }
            // As in the web app, a visitor who is not logged in gets only
            // the first messages.
            const is_spectator = untrack(() => state.is_spectator);
            const history_start = Date.now() / 1000 - recent_view_initial_history_seconds;
            await fetch_recent_view_history(
                (num_fetched, oldest) =>
                    is_spectator ||
                    num_fetched >= recent_view_max_initial_history_size ||
                    (num_fetched >= recent_view_min_initial_history_size &&
                        oldest.timestamp < history_start),
            );
        },
        async load_more_recent_view_history() {
            const {status, found_oldest} = state.recent_view_history;
            if (status === "loading" || found_oldest) {
                return;
            }
            // As in the web app, it also goes on until the oldest unread
            // message.
            const oldest_unread_id = Math.min(...Object.keys(state.unread_message_ids).map(Number));
            await fetch_recent_view_history(
                (num_fetched, oldest) =>
                    num_fetched >= recent_view_load_more_size && oldest.id <= oldest_unread_id,
            );
        },
    };
}
