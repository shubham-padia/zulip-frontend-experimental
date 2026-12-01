// Quoting a message into the compose box, as zulip/zulip's
// web/src/compose_reply.ts quote_messages does for one message
// (Apache-2.0): an empty box opens as a reply to the message, a
// placeholder goes in at the cursor, and the message's Markdown
// replaces it once it arrives.

import {$t} from "../i18n.ts";
import {message_url} from "../message_link.ts";
import {sorted_other_user_ids} from "../narrow_url.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState, Message} from "../state/types.ts";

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

// As the web app's respond_to_message: the compose box opens to the
// message's conversation.
export function reply_options(message: Message, state: AppState): ComposeStartOptions {
    return message.type === "stream"
        ? {
              message_type: "channel",
              trigger: "message_reply",
              channel_id: message.stream_id,
              topic: message.topic,
              keep_composebox_empty: true,
          }
        : {
              message_type: "dm",
              trigger: "message_reply",
              user_ids: sorted_other_user_ids(message.recipient_ids, state.current_user_id),
              keep_composebox_empty: true,
          };
}

export async function quote_message(options: {
    message: Message;
    state: AppState;
    compose: ComposeController;
    get_raw_content: (message_id: number) => Promise<string>;
}): Promise<void> {
    const {message, state, compose} = options;
    const snapshot = compose.snapshot();
    if (!snapshot.open || snapshot.content === "") {
        compose.request({kind: "start", options: reply_options(message, state)});
    }
    const placeholder = $t({defaultMessage: "[Quoting…]"});
    compose.request({kind: "insert_block", text: placeholder});
    let replacement: string;
    try {
        replacement = quote_content(message, await options.get_raw_content(message.id), state);
    } catch {
        // The web app quotes the message's HTML converted to
        // Markdown instead. This client has no converter, so the
        // placeholder goes away.
        replacement = "";
    }
    compose.request({kind: "replace", text: placeholder, replacement});
}
