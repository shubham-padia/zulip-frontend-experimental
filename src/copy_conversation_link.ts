// Copies a link to a channel, a topic or a message in one, adapted
// from zulip/zulip's web/src/clipboard_handler.ts (Apache-2.0).

import {find_channel} from "./state/channel_info.ts";
import type {AppState} from "./state/types.ts";
import {escape_markdown_syntax_characters} from "./topic_link_syntax.ts";
import {topic_display_name} from "./topics.ts";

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
        label += ` > ${format_name(topic_display_name(topic, state.realm))}`;
    }
    return message_id === undefined ? label : `${label} @ 💬`;
}

// The standard clipboard API has no formats like text/x-gfm; a copy
// event does. Returns false where the browser has no copy command.
function copy_formats(formats: Record<string, string>, fallback_text: string): boolean {
    const focused = document.activeElement;
    // Safari copies only when something is selected.
    const selected = document.createElement("input");
    selected.value = fallback_text;
    document.body.append(selected);
    selected.select();

    let is_copied = false;
    const on_copy = (event: ClipboardEvent): void => {
        for (const [type, data] of Object.entries(formats)) {
            event.clipboardData?.setData(type, data);
        }
        event.preventDefault();
        // The feed has its own handler for a copy of messages.
        event.stopImmediatePropagation();
        is_copied = true;
    };
    document.addEventListener("copy", on_copy, {capture: true});
    try {
        // eslint-disable-next-line @typescript-eslint/no-deprecated
        document.execCommand("copy");
    } finally {
        document.removeEventListener("copy", on_copy, {capture: true});
        selected.remove();
        if (focused instanceof HTMLElement && document.activeElement !== focused) {
            focused.focus({preventScroll: true});
        }
    }
    return is_copied;
}

// Copies the URL as text. Where rich text or Markdown is pasted, it
// gives a link named after the conversation, such as
// "#design > logo"; a direct message's link has no name.
export async function copy_conversation_link(
    state: AppState,
    url: string,
    conversation: ConversationInChannel | undefined,
): Promise<void> {
    const label = conversation && conversation_label(state, conversation, (name) => name);
    const markdown_label =
        conversation && conversation_label(state, conversation, escape_markdown_syntax_characters);
    if (label !== undefined && "execCommand" in document) {
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.textContent = label;
        const formats = {
            "text/plain": url,
            "text/html": link.outerHTML,
            "text/x-gfm": `[${markdown_label}](${url})`,
        };
        if (copy_formats(formats, url)) {
            return;
        }
    }
    await navigator.clipboard.writeText(url);
}
