// A message as plain text, for places that show it on a few lines, as
// zulip/zulip's web/src/message_notifications.ts and ui_util.ts
// (Apache-2.0).

import {$t} from "../i18n.ts";
import type {Message} from "../state/types.ts";

import {emoji_code_to_text} from "./emoji.ts";

// A link to a message on this server, such as
// "#narrow/channel/9-Denmark/near/5".
function is_same_server_message_link(href: string): boolean {
    return /^\/?#narrow\/(?:channel|dm)\/(?:.*\/)?near\/\d+\/?$/.test(href);
}

// As ui_util.is_user_said_paragraph: the "@Hamlet said:" line
// above a quote.
function is_user_said_paragraph(element: Element): boolean {
    const mentions = element.querySelectorAll(".user-mention");
    const message_links = [...element.querySelectorAll("a[href]")].filter((link) =>
        is_same_server_message_link(link.getAttribute("href") ?? ""),
    );
    const [mention] = mentions;
    const [message_link] = message_links;
    if (mentions.length !== 1 || message_links.length !== 1 || !mention || !message_link) {
        return false;
    }
    const remaining_text = (element.textContent ?? "")
        .replace(mention.textContent ?? "", "")
        .replace(message_link.textContent ?? "", "");
    return remaining_text.trim() === ":";
}

// Quotes become "[…]", unless the message is nothing but quotes.
function potentially_collapse_quotes(content: Element): void {
    const children = [...content.children];
    const collapsible = children.map(
        (child) => child.tagName === "BLOCKQUOTE" || is_user_said_paragraph(child),
    );
    if (collapsible.every(Boolean) || collapsible.every((value) => !value)) {
        return;
    }
    for (const [index, child] of children.entries()) {
        if (collapsible[index] === true) {
            // A run of quotes collapses to one "[…]".
            child.textContent = index > 0 && collapsible[index - 1] === true ? "" : "[…]";
        }
    }
}

// The plain text of a message's rendered content, as the web app's
// get_notification_content shows it: emoji as Unicode characters,
// math as its LaTeX, quotes collapsed and spoilers hidden. Changes the
// element.
function content_text(content: Element): string {
    for (const emoji of content.querySelectorAll(".emoji")) {
        if (emoji.tagName === "IMG") {
            // Custom emoji have no Unicode character.
            emoji.replaceWith(emoji.getAttribute("alt") ?? "");
            continue;
        }
        const code = /(?:^|\s)emoji-([\da-f-]+)(?:\s|$)/i.exec(emoji.className)?.[1];
        const unicode = code === undefined ? undefined : emoji_code_to_text(code);
        emoji.replaceWith(unicode ?? emoji.textContent ?? "");
    }
    for (const katex of content.querySelectorAll("span.katex")) {
        const latex = katex.querySelector('annotation[encoding="application/x-tex"]');
        katex.replaceWith(`$$${latex?.textContent ?? ""}$$`);
    }
    potentially_collapse_quotes(content);
    for (const spoiler of content.querySelectorAll(".spoiler-block")) {
        spoiler.querySelector(".spoiler-content")?.remove();
        const header = spoiler.querySelector(".spoiler-header");
        if (header !== null) {
            const text = (header.textContent ?? "").trim();
            header.textContent = text.length > 0 ? `${text} (…)` : "(…)";
        }
    }
    const has_file =
        content.querySelector(
            ".message_inline_image, .inline-image, a[href^='/user_uploads'], img[src^='/user_uploads'], audio[src^='/user_uploads']",
        ) !== null;
    const text = content.textContent ?? "";
    return text.trim() === "" && has_file ? $t({defaultMessage: "(attached file)"}) : text;
}

// The plain text of a part of a message, on one line.
export function element_text(element: Element): string {
    const content = document.createElement("div");
    content.append(...element.cloneNode(true).childNodes);
    return content_text(content).replaceAll(/\s+/g, " ").trim();
}

export function message_text(
    message: Pick<Message, "content" | "is_me_message" | "sender_full_name">,
): string {
    const text = content_text(new DOMParser().parseFromString(message.content, "text/html").body);
    if (message.is_me_message) {
        // "/me waves" reads "King Hamlet waves".
        return message.sender_full_name + text.slice(3);
    }
    return text;
}
