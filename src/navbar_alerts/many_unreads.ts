// Whether to offer someone who was away to mark every message as
// read, which zulip/zulip calls declaring bankruptcy.

import {fetch_server_page} from "../api/server_page.ts";
import type {AppState} from "../state/types.ts";

const many_unreads = 500;
const away_seconds = 2 * 24 * 60 * 60;

export type ManyUnreads = {
    count: number;
    // Whether the server left out older unread messages.
    is_at_least: boolean;
};

// Undefined if there is nothing to offer, as for someone who never
// read a message.
export async function find_many_unreads(
    state: Pick<AppState, "old_unreads_missing" | "unread_message_ids">,
    now_ms: number,
): Promise<ManyUnreads | undefined> {
    const count = Object.keys(state.unread_message_ids).length;
    const is_at_least = state.old_unreads_missing;
    if (count <= many_unreads) {
        return undefined;
    }
    // The state's page_params may be from an earlier day.
    const page = await fetch_server_page();
    const last_read = page?.page_params.furthest_read_time ?? null;
    return last_read !== null && now_ms / 1000 - last_read > away_seconds
        ? {count, is_at_least}
        : undefined;
}
