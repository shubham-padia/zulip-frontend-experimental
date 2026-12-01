// Who has read a message, as zulip/zulip's web/src/read_receipts.ts
// (Apache-2.0) lists them in its read receipts modal.

import {$t, intl} from "../i18n.ts";
import type {AppState, Message} from "../state/types.ts";

// As the web app, the open list refreshes every minute, since no
// event tells the client that someone read a message.
export const READ_RECEIPTS_POLLING_INTERVAL_MS = 60 * 1000;

// The bot whose messages, such as notices of moved topics, have no
// read receipts.
const NOTIFICATION_BOT_EMAIL = "notification-bot@zulip.com";

export type ReadReceiptUser = {
    user_id: number;
    full_name: string;
    avatar_url: string;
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
    const compare = new Intl.Collator(intl.locale).compare;
    return user_ids
        .map((user_id) => {
            const user = state.users[user_id];
            return {
                user_id,
                full_name: user?.full_name ?? $t({defaultMessage: "Unknown user"}),
                avatar_url: user?.avatar_url ?? `/avatar/${user_id}`,
            };
        })
        .toSorted((a, b) => compare(a.full_name, b.full_name));
}

// Marks the link's text in the translated message, so that the text
// around it stays one translation. A private use character, which
// translations do not have.
const LINK_MARK = "\u{E000}";

// The info line over the list, as parts of text, one of them a link
// to the help center's page on read receipts.
export function read_receipts_info_parts(count: number): {text: string; is_link: boolean}[] {
    const text = $t(
        {
            defaultMessage:
                "{num_of_people, plural, one {This message has been <z-link>read</z-link> by {num_of_people} person:} other {This message has been <z-link>read</z-link> by {num_of_people} people:}}",
        },
        {
            num_of_people: count,
            "z-link": (chunks) => `${LINK_MARK}${chunks.join("")}${LINK_MARK}`,
        },
    );
    return text
        .split(LINK_MARK)
        .map((part, index) => ({text: part, is_link: index % 2 === 1}))
        .filter((part) => part.text !== "");
}
