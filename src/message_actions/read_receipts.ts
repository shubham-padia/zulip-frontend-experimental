// Who has read a message, as zulip/zulip's web/src/read_receipts.ts
// (Apache-2.0) lists them in its read receipts modal.

import {$t} from "../i18n.ts";
import {is_user_muted} from "../muted_users.ts";
import {plain_users} from "../state/plain_state.ts";
import type {AppState, Message} from "../state/types.ts";
import {strcmp} from "../util.ts";

// As the web app, the open list refreshes every minute, since no
// event tells the client that someone read a message.
export const READ_RECEIPTS_POLLING_INTERVAL_MS = 60 * 1000;

// The bot whose messages, such as notices of moved topics, have no
// read receipts.
export const NOTIFICATION_BOT_EMAIL = "notification-bot@zulip.com";

export type ReadReceiptUser = {
    user_id: number;
    full_name: string;
};

export function is_notification_bot_message(message: Message): boolean {
    return message.sender_email === NOTIFICATION_BOT_EMAIL;
}

// The users, sorted by name as the web app's people.compare_by_name
// sorts them. A user the client does not know is one the current
// user cannot access, whom Zulip calls "Unknown user".
export function read_receipt_users(
    user_ids: readonly number[],
    state: Pick<AppState, "users">,
): ReadReceiptUser[] {
    return user_ids
        .map((user_id) => {
            const user = state.users[user_id];
            return {
                user_id,
                full_name: user?.full_name ?? $t({defaultMessage: "Unknown user"}),
            };
        })
        .toSorted((a, b) => strcmp(a.full_name, b.full_name));
}

// How many people could be among the message's readers, or undefined
// while the client doesn't know who gets the message. As the server
// lists readers, this leaves out the sender, deactivated users and
// those the user muted. It also leaves out bots, which seldom mark
// messages as read. Whoever has read it counts, even if they have left
// the channel since. Who keeps their read receipts private is not
// known, so they count too.
export function count_possible_readers(
    message: Message,
    reader_ids: readonly number[],
    state: AppState,
): number | undefined {
    let recipient_ids: readonly number[];
    if (message.type === "private") {
        recipient_ids = message.recipient_ids;
    } else {
        const subscribers = state.channel_subscribers[message.stream_id];
        if (subscribers?.status !== "loaded") {
            return undefined;
        }
        recipient_ids = Object.keys(subscribers.subscribed).map(Number);
    }
    const users = plain_users(state);
    const possible_reader_ids = new Set(reader_ids);
    for (const user_id of recipient_ids) {
        const user = users[user_id];
        if (
            user_id !== message.sender_id &&
            user?.is_bot !== true &&
            user?.is_active !== false &&
            !is_user_muted(state, user_id)
        ) {
            possible_reader_ids.add(user_id);
        }
    }
    return possible_reader_ids.size;
}
