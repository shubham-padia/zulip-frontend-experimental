// Whether to offer someone who was away to mark every message as
// read, which zulip/zulip calls declaring bankruptcy.

import type {Account} from "../api/client.ts";
import {get_messages} from "../api/messages.ts";
import type {AppState} from "../state/types.ts";

const many_unreads = 500;
const away_seconds = 2 * 24 * 60 * 60;

export type ManyUnreads = {
    count: number;
    // Whether the server left out older unread messages.
    is_at_least: boolean;
};

// The web app's page says when the user last marked messages as read.
// The API does not, so this goes by when the newest message they have
// read was sent. Undefined if there is nothing to offer, as for
// someone who never read a message.
export async function find_many_unreads(
    account: Account,
    state: Pick<AppState, "old_unreads_missing" | "unread_message_ids">,
    now_ms: number,
): Promise<ManyUnreads | undefined> {
    const count = Object.keys(state.unread_message_ids).length;
    const is_at_least = state.old_unreads_missing;
    if (count <= many_unreads) {
        return undefined;
    }
    const {messages} = await get_messages({
        account,
        narrow: [{operator: "is", operand: "unread", negated: true}],
        anchor: "newest",
        num_before: 1,
        num_after: 0,
    });
    const last_read = messages.at(-1)?.timestamp;
    return last_read !== undefined && now_ms / 1000 - last_read > away_seconds
        ? {count, is_at_least}
        : undefined;
}
