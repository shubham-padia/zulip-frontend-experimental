// Replying to, quoting and forwarding a message, as zulip/zulip's
// web/src/compose_reply.ts respond_to_message and quote_messages
// (Apache-2.0). Quoting one message opens an empty box as a reply to
// it, puts a placeholder in at the cursor, and replaces it with the
// message's Markdown once that arrives. Forwarding starts a new
// message with the quote, from the message's channel and topic, or
// to no one yet for a direct message, and focuses the recipient.

import {$t} from "../i18n.ts";
import {message_url} from "../message_link.ts";
import {sorted_other_user_ids} from "../narrow_url.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState, Message} from "../state/types.ts";

import type {ComposeController, ComposeStartOptions} from "./compose_state.ts";
import {get_mention_syntax} from "./compose_typeahead.ts";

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

// As the web app's generate_replace_content for a message quoted on
// its own: who said it, with a link to it, then the quote.
export function quote_content(message: Message, raw_content: string, state: AppState): string {
    const sender_name = state.users[message.sender_id]?.full_name ?? message.sender_full_name;
    const said = $t(
        {defaultMessage: "{username} [said]({link_to_message}):"},
        {
            username: `@_**${sender_name}|${message.sender_id}**`,
            link_to_message: message_url(
                message,
                make_narrow_url_context(state),
                state.realm.realm_url,
            ),
        },
    );
    const fence = get_unused_fence(raw_content);
    return `${said}\n${fence}quote\n${raw_content}\n${fence}`;
}

// The @ key's mention of a message's sender, as the web app's
// reply_with_mention: by the name the message was sent with, and
// with the sender's id when another user has the same name.
export function sender_mention(message: Message, state: AppState): string {
    const name = message.sender_full_name;
    const duplicate =
        Object.values(state.users).filter((user) => user.full_name === name).length > 1;
    return get_mention_syntax(name, message.sender_id, false, duplicate);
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

type QuoteOptions = {
    message: Message;
    state: AppState;
    compose: ComposeController;
    get_raw_content: (message_id: number) => Promise<string>;
    // The Markdown to quote instead of the whole message, such as the
    // part of it that the user selected.
    quote_markdown?: string | undefined;
};

function quoting_placeholder(): string {
    return $t({defaultMessage: "[Quoting…]"});
}

export async function quote_message(options: QuoteOptions): Promise<void> {
    const {message, state, compose} = options;
    const snapshot = compose.snapshot();
    if (!snapshot.open || snapshot.content === "") {
        compose.request({
            kind: "start",
            options: {
                ...reply_options(message, "conversation", state.current_user_id),
                keep_composebox_empty: true,
            },
        });
    }
    compose.request({kind: "insert_block", text: quoting_placeholder()});
    await replace_placeholder_with_quote(options);
}

export async function forward_message(options: QuoteOptions): Promise<void> {
    const {message, compose} = options;
    compose.request({
        kind: "start",
        options:
            message.type === "stream"
                ? {
                      message_type: "channel",
                      trigger: "forward_message",
                      channel_id: message.stream_id,
                      topic: message.topic,
                      content: quoting_placeholder(),
                  }
                : {
                      message_type: "dm",
                      trigger: "forward_message",
                      user_ids: [],
                      content: quoting_placeholder(),
                  },
    });
    await replace_placeholder_with_quote(options);
}

async function replace_placeholder_with_quote(options: QuoteOptions): Promise<void> {
    const {message, state, compose} = options;
    const placeholder = quoting_placeholder();
    let replacement: string;
    try {
        replacement = quote_content(
            message,
            options.quote_markdown ?? (await options.get_raw_content(message.id)),
            state,
        );
    } catch {
        // The web app quotes the message's HTML converted to
        // Markdown instead. This client has no converter, so the
        // placeholder goes away.
        replacement = "";
    }
    compose.request({kind: "replace", text: placeholder, replacement});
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
