// Replying to, quoting and forwarding a message, as zulip/zulip's
// web/src/compose_reply.ts respond_to_message and quote_messages
// (Apache-2.0). Quoting messages of one conversation opens an empty
// box as a reply there, puts a placeholder in at the cursor, and
// replaces it with the messages' Markdown once that arrives.
// Forwarding starts a new message with the quote, from the messages'
// channel and topic, or to no one yet for a direct message, and
// focuses the recipient.

import {$t, intl} from "../i18n.ts";
import {feed_selection} from "../message_feed/message_selection.ts";
import {message_url} from "../message_link.ts";
import {get_mention_syntax, sorted_other_user_ids} from "../people.ts";
import {find_channel} from "../state/channel_info.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState, Message, MessageRecipient} from "../state/types.ts";
import {get_stream_topic_link_syntax} from "../topic_link_syntax.ts";
import {get_final_topic_display_name} from "../topics.ts";
import {strcmp} from "../util.ts";

import {message_recipient} from "./compose_fade.ts";
import {paste_context, paste_handler_converter} from "./compose_paste.ts";
import {same_recipient} from "./compose_recipient.ts";
import type {ComposeController, ComposeStartOptions} from "./compose_state.ts";

// As the web app's fenced_code.get_unused_fence: a fence of
// backticks longer than any the content starts a line with. The
// server's Markdown processor drops STX and ETX characters and
// treats a lone \r as a line break.
export function get_unused_fence(content: string): string {
    // eslint-disable-next-line no-control-regex
    const normalized = content.replaceAll(/[\u{2}\u{3}]/gu, "").replaceAll("\r", "\n");
    let length = 3;
    for (const match of normalized.matchAll(/^ {0,3}(`{3,})/gm)) {
        length = Math.max(length, match[1]!.length + 1);
    }
    return "`".repeat(length);
}

function silent_mention(user_id: number, name: string, state: AppState): string {
    return get_mention_syntax(name, user_id, true, state);
}

// What the line before a quote says: who said it, with a link to the
// message, and where, if the message is forwarded or quoted with
// others.
function get_quote_context_for_message(
    message: Message,
    state: AppState,
    with_recipient: boolean,
): string {
    const url_context = make_narrow_url_context(state);
    const sender_name = state.users[message.sender_id]?.full_name ?? message.sender_full_name;
    const said = {
        username: `@_**${sender_name}|${message.sender_id}**`,
        link_to_message: message_url(message, url_context, state.realm.realm_url),
    };
    if (with_recipient && message.type === "stream") {
        const channel = find_channel(state, message.stream_id);
        if (channel !== undefined) {
            const topic_link = get_stream_topic_link_syntax(
                channel,
                message.topic,
                get_final_topic_display_name("", state.realm),
                url_context,
                message.id,
            );
            return $t(
                {defaultMessage: "{username} [said]({link_to_message}) in {topic_link}:"},
                {...said, topic_link},
            );
        }
    }
    if (with_recipient && message.type === "private") {
        const others = message.recipient_ids.filter((user_id) => user_id !== message.sender_id);
        const mentions = (others.length === 0 ? [message.sender_id] : others)
            .map((user_id) => silent_mention(user_id, state.users[user_id]?.full_name ?? "", state))
            .toSorted(strcmp);
        return $t(
            {
                defaultMessage:
                    "{username} [said]({link_to_message}) to {list_of_recipient_mentions}:",
            },
            {...said, list_of_recipient_mentions: intl.formatList(mentions)},
        );
    }
    return $t({defaultMessage: "{username} [said]({link_to_message}):"}, said);
}

type QuotedMessage = {message: Message; raw_content: string};

// As the web app's generate_replace_content: each message in a quote
// block, after a line with its context. A message quoted right after
// another of the same conversation says only what differs.
export function quote_content(
    quoted: readonly QuotedMessage[],
    state: AppState,
    forward = false,
): string {
    return quoted
        .map(({message, raw_content}, index) => {
            const fence = get_unused_fence(raw_content);
            const quote = `${fence}quote\n${raw_content}\n${fence}`;
            const previous = quoted[index - 1]?.message;
            const same_conversation =
                previous !== undefined && have_same_recipient([previous, message], state);
            if (same_conversation && previous.sender_id === message.sender_id) {
                return quote;
            }
            const with_recipient = (forward || quoted.length > 1) && !same_conversation;
            return `${get_quote_context_for_message(message, state, with_recipient)}\n${quote}`;
        })
        .join("\n\n");
}

// The @ key's mention of a message's sender, as the web app's
// reply_with_mention: by the name the message was sent with, and
// with the sender's id when another user has the same name.
export function sender_mention(message: Message, state: AppState): string {
    return get_mention_syntax(message.sender_full_name, message.sender_id, false, state);
}

// How the compose box opens to reply to a message: to its
// conversation, or, for the R key ("personal"), to a direct message
// to its sender.
export function reply_options(
    message: Message,
    reply_type: "conversation" | "personal",
    current_user_id: number,
): ComposeStartOptions {
    if (reply_type === "personal") {
        return {message_type: "dm", trigger: "message_reply", user_ids: [message.sender_id]};
    }
    if (message.type === "private") {
        return {
            message_type: "dm",
            trigger: "message_reply",
            user_ids: sorted_other_user_ids(message.recipient_ids, current_user_id),
        };
    }
    return {
        message_type: "channel",
        trigger: "message_reply",
        channel_id: message.stream_id,
        topic: message.topic,
    };
}

function have_same_recipient(messages: readonly Message[], state: AppState): boolean {
    const recipients = messages.map((message) => message_recipient(message, state.current_user_id));
    return recipients.every((recipient) => same_recipient(recipient, recipients[0]!));
}

// How the box opens for the quotes. One message, or several of one
// conversation, are replied to there, or forwarded from there. As the
// web app's quote_multiple_messages, several conversations leave the
// part of the recipient that they do not share to the user.
function quote_start_options(
    messages: readonly [Message, ...Message[]],
    state: AppState,
    forward: boolean,
): ComposeStartOptions {
    const [first] = messages;
    const content = quoting_placeholder();
    if (!forward && have_same_recipient(messages, state)) {
        return {
            ...reply_options(first, "conversation", state.current_user_id),
            keep_composebox_empty: true,
        };
    }
    const trigger = forward ? "forward_message" : "quote_messages";
    const same_channel =
        first.type === "stream" &&
        messages.every(
            (message) => message.type === "stream" && message.stream_id === first.stream_id,
        );
    if (same_channel) {
        return {
            message_type: "channel",
            trigger,
            channel_id: first.stream_id,
            topic: first.topic,
            content,
        };
    }
    const one_kind_of_dm = forward
        ? have_same_recipient(messages, state)
        : messages.every((message) => message.type === "private");
    if (one_kind_of_dm) {
        return {message_type: "dm", trigger, user_ids: [], content};
    }
    return {message_type: "channel", trigger, channel_id: undefined, topic: "", content};
}

export type QuoteOptions = {
    // Oldest first.
    messages: readonly [Message, ...Message[]];
    state: AppState;
    compose: ComposeController;
    // The messages' Markdown, by id. Messages the server did not send
    // may be missing.
    get_raw_contents: (message_ids: readonly number[]) => Promise<ReadonlyMap<number, string>>;
    // The Markdown to quote instead of the whole message, such as the
    // part of it that the user selected.
    quote_markdown?: string | undefined;
};

function quoting_placeholder(): string {
    return $t({defaultMessage: "[Quoting…]"});
}

export async function quote_messages(options: QuoteOptions): Promise<void> {
    const {messages, state, compose} = options;
    const start = quote_start_options(messages, state, false);
    const snapshot = compose.snapshot();
    // As the web app's get_textarea_to_quote, quotes that need no
    // recipient go where the user wrote last.
    const editor = start.content === undefined ? compose.last_editor() : undefined;
    if (editor !== undefined) {
        editor.insert_block(quoting_placeholder());
        editor.replace(quoting_placeholder(), await get_quote(options, false));
        return;
    }
    if (start.content !== undefined) {
        compose.request({kind: "start", options: start});
    } else {
        if (!snapshot.open || snapshot.content === "") {
            compose.request({kind: "start", options: start});
            // Quoting one message replies to it.
            const [message] = messages;
            if (messages.length === 1) {
                feed_selection(state).read(message.id);
            }
        }
        compose.request({kind: "insert_block", text: quoting_placeholder()});
    }
    compose.request({
        kind: "replace",
        text: quoting_placeholder(),
        replacement: await get_quote(options, false),
    });
}

// What a forwarded message says.
export async function get_forward_content(options: QuoteOptions): Promise<string> {
    return get_quote(options, true);
}

// Opens the box with the quotes, for the user to choose where they go,
// unless that is known already.
export async function forward_messages(
    options: QuoteOptions,
    to?: MessageRecipient,
): Promise<void> {
    const {messages, state, compose} = options;
    compose.request({
        kind: "start",
        options:
            to === undefined
                ? quote_start_options(messages, state, true)
                : recipient_start_options(to),
    });
    compose.request({
        kind: "replace",
        text: quoting_placeholder(),
        replacement: await get_forward_content(options),
    });
}

function recipient_start_options(to: MessageRecipient): ComposeStartOptions {
    const base = {trigger: "message_reply", content: quoting_placeholder()} as const;
    return to.kind === "channel"
        ? {...base, message_type: "channel", channel_id: to.channel_id, topic: to.topic}
        : {...base, message_type: "dm", user_ids: to.user_ids};
}

// As the web app: waiting longer than this for the Markdown would feel
// as if quoting were broken.
const RAW_CONTENT_TIMEOUT_MS = 1000;

async function raw_contents_in_time(options: QuoteOptions): Promise<ReadonlyMap<number, string>> {
    const timeout = Promise.withResolvers<ReadonlyMap<number, string>>();
    const timer = setTimeout(() => {
        timeout.resolve(new Map());
    }, RAW_CONTENT_TIMEOUT_MS);
    try {
        return await Promise.race([
            options.get_raw_contents(options.messages.map((message) => message.id)),
            timeout.promise,
        ]);
    } catch {
        // Such as while the client is offline.
        return new Map();
    } finally {
        clearTimeout(timer);
    }
}

async function get_quote(options: QuoteOptions, forward: boolean): Promise<string> {
    const {messages, state, quote_markdown} = options;
    const raw_contents =
        quote_markdown === undefined
            ? await raw_contents_in_time(options)
            : new Map([[messages[0].id, quote_markdown]]);
    const quoted = messages.map((message) => ({
        message,
        // The rendered message, turned back into Markdown, stands in
        // for the Markdown that did not load.
        raw_content:
            raw_contents.get(message.id) ??
            paste_handler_converter(message.content, paste_context(state)),
    }));
    return quote_content(quoted, state, forward);
}

// As the user card's "Reply mentioning user": opens the box as a
// reply to the message, unless it is open, and puts the mention in
// at the cursor.
export function reply_mentioning(options: {
    message: Message;
    mention: string;
    state: AppState;
    compose: ComposeController;
}): void {
    const {message, mention, state, compose} = options;
    if (!compose.snapshot().open) {
        compose.request({
            kind: "start",
            options: {
                ...reply_options(message, "conversation", state.current_user_id),
                keep_composebox_empty: true,
            },
        });
    }
    compose.request({kind: "insert_inline", text: mention});
}
