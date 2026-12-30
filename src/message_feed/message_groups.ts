// Groups a narrow's messages the way Zulip's message list does (see
// zulip/zulip's web/src/message_list_view.ts): consecutive messages
// to the same conversation share one recipient header, and inside
// it, consecutive messages from one sender on the same day share
// one sender line, except /me messages.
//
// The feed draws only the blocks near the screen, so a long
// conversation is cut into several blocks, which look like one.

import {is_same_day} from "../dates.ts";
import type {Message} from "../state/types.ts";
import {same_stream_and_topic} from "../util.ts";

// What the user did between two messages of a channel.
export type SubscriptionChange = "subscribed" | "unsubscribed";

export type SenderRun = {
    sender_id: number;
    message_ids: number[];
    // The run goes on from the end of the previous block, so it does
    // not show its sender again.
    continued: boolean;
    // The run starts a new day, or the feed, so a date divider goes
    // above it. The date shows the year when it changed.
    date_divider: boolean;
    year_changed: boolean;
    // The run's first message is the first one new to the user, so a
    // tag above it says how many are.
    starts_new_messages: boolean;
    // A divider above the run says so, as Zulip's
    // want_subscription_status_divider.
    subscription_change: SubscriptionChange | undefined;
};

export type RecipientBlock = {
    // The id of the block's first message, which names the block
    // for as long as that message stays first.
    key: number;
    // The first message of the conversation's messages here, which
    // the recipient header describes. It is in an earlier block when
    // this one is continued.
    header_message_id: number;
    // The block goes on from the previous one, or the next one goes on
    // from it, with no gap and no recipient header between them.
    continued: boolean;
    continues: boolean;
    sender_runs: SenderRun[];
    // The conversation's messages start in a different year than the
    // messages before them, so the date copied with them shows it.
    year_changed: boolean;
    // A note above the header says so, as Zulip's bookend_top.
    subscription_change: SubscriptionChange | undefined;
};

// A block is cut about every this many messages.
const BLOCK_CUT_INTERVAL = 8;

// Where a block is cut depends on the message alone, so loading older
// messages, or adding or removing some, leaves the other blocks as
// they are.
function is_block_cut(message: Message): boolean {
    return message.id % BLOCK_CUT_INTERVAL === 0;
}

export function same_recipient(a: Message, b: Message): boolean {
    if (a.type === "stream" && b.type === "stream") {
        return same_stream_and_topic(a, b);
    }
    if (a.type === "private" && b.type === "private") {
        return a.recipient_ids.join(",") === b.recipient_ids.join(",");
    }
    return false;
}

function local_date(message: Message): Date {
    return new Date(message.timestamp * 1000);
}

function same_day(a: Message, b: Message): boolean {
    return is_same_day(local_date(a), local_date(b));
}

function same_year(a: Message, b: Message): boolean {
    return local_date(a).getFullYear() === local_date(b).getFullYear();
}

// Messages missing from `messages` are skipped. With
// `shows_subscription_changes`, for messages of one channel, the
// groups note where the user subscribed or unsubscribed. The messages
// from `new_from_id` on are new to the user. Without
// `collapse_messages`, for views such as a search that may lack
// messages between two of the same conversation, each message gets a
// header and a sender line of its own, as in Zulip.
export function group_messages(
    message_ids: readonly number[],
    messages: Readonly<Record<number, Message>>,
    shows_subscription_changes = false,
    new_from_id?: number,
    collapse_messages = true,
): RecipientBlock[] {
    const blocks: RecipientBlock[] = [];
    let block: RecipientBlock | undefined;
    let run: SenderRun | undefined;
    let previous: Message | undefined;
    // Whether the user was not subscribed when the last message that
    // tells was sent.
    let was_historical: boolean | undefined;
    let found_new = false;

    for (const message_id of message_ids) {
        const message = messages[message_id];
        if (message === undefined) {
            continue;
        }

        const starts_new_messages: boolean =
            !found_new && new_from_id !== undefined && message.id >= new_from_id;
        found_new ||= starts_new_messages;
        const new_day: boolean = previous === undefined || !same_day(previous, message);
        const year_changed: boolean = previous !== undefined && !same_year(previous, message);

        let subscription_change: SubscriptionChange | undefined;
        if (shows_subscription_changes && message.is_historical !== undefined) {
            if (was_historical !== undefined && was_historical !== message.is_historical) {
                subscription_change = message.is_historical ? "unsubscribed" : "subscribed";
            }
            was_historical = message.is_historical;
        }

        if (
            block === undefined ||
            previous === undefined ||
            !collapse_messages ||
            !same_recipient(previous, message)
        ) {
            run = {
                sender_id: message.sender_id,
                message_ids: [message.id],
                continued: false,
                date_divider: new_day,
                year_changed,
                starts_new_messages,
                subscription_change: undefined,
            };
            block = {
                key: message.id,
                header_message_id: message.id,
                continued: false,
                continues: false,
                sender_runs: [run],
                year_changed,
                subscription_change,
            };
            blocks.push(block);
            previous = message;
            continue;
        }

        const same_run =
            run?.sender_id === message.sender_id &&
            !new_day &&
            !starts_new_messages &&
            // A /me message always shows its sender, as in Zulip.
            !previous.is_me_message &&
            !message.is_me_message;
        const cut = is_block_cut(message);
        if (cut) {
            block.continues = true;
            block = {
                key: message.id,
                header_message_id: block.header_message_id,
                continued: true,
                continues: false,
                sender_runs: [],
                year_changed: block.year_changed,
                subscription_change: undefined,
            };
            blocks.push(block);
        }
        if (run !== undefined && same_run && !cut && subscription_change === undefined) {
            run.message_ids.push(message.id);
        } else {
            run = {
                sender_id: message.sender_id,
                message_ids: [message.id],
                continued: same_run,
                date_divider: new_day,
                year_changed,
                starts_new_messages,
                subscription_change,
            };
            block.sender_runs.push(run);
        }
        previous = message;
    }
    return blocks;
}
