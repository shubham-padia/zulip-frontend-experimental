// Groups a narrow's messages the way Zulip's message list does (see
// zulip/zulip's web/src/message_list_view.ts): consecutive messages
// to the same conversation share one recipient header, and inside
// it, consecutive messages from one sender on the same day share
// one sender line, except /me messages.

import type {Message} from "../state/types.ts";

export type SenderRun = {
    sender_id: number;
    message_ids: number[];
    // The run starts a new day inside its block, so a date divider
    // goes above it, as Zulip's want_date_divider. The date shows the
    // year when it changed.
    date_divider: boolean;
    year_changed: boolean;
};

export type RecipientBlock = {
    // The id of the block's first message, which names the block
    // for as long as that message stays first.
    key: number;
    sender_runs: SenderRun[];
    // The block starts on the same day as the previous block ends,
    // so the header can leave out its date.
    date_unchanged: boolean;
    // The block starts in a different year than the previous block
    // ends, so its date shows the year.
    year_changed: boolean;
};

export function same_recipient(a: Message, b: Message): boolean {
    if (a.type === "stream" && b.type === "stream") {
        // Topics are case-insensitive.
        return a.stream_id === b.stream_id && a.topic.toLowerCase() === b.topic.toLowerCase();
    }
    if (a.type === "private" && b.type === "private") {
        return a.recipient_ids.join(",") === b.recipient_ids.join(",");
    }
    return false;
}

function local_date(message: Message): Date {
    return new Date(message.timestamp * 1000);
}

export function same_day(a: Message, b: Message): boolean {
    return local_date(a).toDateString() === local_date(b).toDateString();
}

function same_year(a: Message, b: Message): boolean {
    return local_date(a).getFullYear() === local_date(b).getFullYear();
}

// Messages missing from `messages` are skipped.
export function group_messages(
    message_ids: readonly number[],
    messages: Readonly<Record<number, Message>>,
): RecipientBlock[] {
    const blocks: RecipientBlock[] = [];
    let block: RecipientBlock | undefined;
    let run: SenderRun | undefined;
    let previous: Message | undefined;

    for (const message_id of message_ids) {
        const message = messages[message_id];
        if (message === undefined) {
            continue;
        }

        if (block === undefined || previous === undefined || !same_recipient(previous, message)) {
            run = {
                sender_id: message.sender_id,
                message_ids: [message.id],
                date_divider: false,
                year_changed: false,
            };
            block = {
                key: message.id,
                sender_runs: [run],
                date_unchanged: previous !== undefined && same_day(previous, message),
                year_changed: previous !== undefined && !same_year(previous, message),
            };
            blocks.push(block);
        } else if (
            run !== undefined &&
            run.sender_id === message.sender_id &&
            same_day(previous, message) &&
            // A /me message always shows its sender, as in Zulip.
            !previous.is_me_message &&
            !message.is_me_message
        ) {
            run.message_ids.push(message.id);
        } else {
            const new_day = !same_day(previous, message);
            run = {
                sender_id: message.sender_id,
                message_ids: [message.id],
                date_divider: new_day,
                year_changed: new_day && !same_year(previous, message),
            };
            block.sender_runs.push(run);
        }
        previous = message;
    }
    return blocks;
}
