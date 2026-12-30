// Copies a link to a channel, a topic or a message in one, adapted
// from zulip/zulip's web/src/clipboard_handler.ts (Apache-2.0).

import {copy_formats, copy_text} from "./copy_text.ts";
import {hotkey_feedback} from "./hotkeys/hotkey_feedback.ts";
import {$t} from "./i18n.ts";
import {find_channel} from "./state/channel_info.ts";
import type {AppState} from "./state/types.ts";
import {escape_markdown_syntax_characters} from "./topic_link_syntax.ts";
import {get_final_topic_display_name} from "./topics.ts";

export type ConversationInChannel = {channel_id: number; topic?: string; message_id?: number};

function conversation_label(
    state: AppState,
    conversation: ConversationInChannel,
    format_name: (name: string) => string,
): string | undefined {
    const {channel_id, topic, message_id} = conversation;
    const channel = find_channel(state, channel_id);
    if (channel === undefined) {
        return undefined;
    }
    let label = `#${format_name(channel.name)}`;
    if (topic !== undefined) {
        label += ` > ${format_name(get_final_topic_display_name(topic, state.realm))}`;
    }
    return message_id === undefined ? label : `${label} @ 💬`;
}

// Copies the URL as text. Where rich text or Markdown is pasted, it
// gives a link named after the conversation, such as
// "#design > logo"; a direct message's link has no name.
async function copy_link(
    state: AppState,
    url: string,
    conversation: ConversationInChannel | undefined,
): Promise<void> {
    const label = conversation && conversation_label(state, conversation, (name) => name);
    const markdown_label =
        conversation && conversation_label(state, conversation, escape_markdown_syntax_characters);
    if (label !== undefined) {
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.textContent = label;
        const formats = {
            "text/plain": url,
            "text/html": link.outerHTML,
            "text/x-gfm": `[${markdown_label}](${url})`,
        };
        // The standard clipboard API has no formats like
        // text/x-gfm; a copy event does.
        if (copy_formats(formats, url)) {
            return;
        }
    }
    await copy_text(url);
}

// Copies the URL, and tells the user whether that worked.
export async function copy_conversation_link(
    state: AppState,
    url: string,
    conversation: ConversationInChannel | undefined,
    done_text = $t({defaultMessage: "Copied!"}),
): Promise<void> {
    const feedback = hotkey_feedback(state);
    try {
        await copy_link(state, url, conversation);
        feedback.show({kind: "done", text: done_text});
    } catch {
        feedback.show({kind: "failed", text: $t({defaultMessage: "Could not copy the link."})});
    }
}
