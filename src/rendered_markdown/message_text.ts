// A message as plain text, for places that show it on a few lines, as
// zulip/zulip's web/src/message_notifications.ts and ui_util.ts
// (Apache-2.0).

import {$t} from "../i18n.ts";
import type {Message} from "../state/types.ts";
import {is_numeric_string} from "../util.ts";

import {emoji_code_to_text} from "./emoji.ts";

// As hash_parser.is_same_server_message_link: a link to a message
// on this server, such as "#narrow/channel/9-Denmark/near/5".
function is_message_link(href: string): boolean {
    const hash_index = href.indexOf("#");
    if (hash_index === -1) {
        return false;
    }
    const sections = href.slice(hash_index + 1).split("/");
    return (
        sections[0] === "narrow" &&
        (sections[1] === "channel" || sections[1] === "dm") &&
        sections.at(-2) === "near" &&
        is_numeric_string(sections.at(-1) ?? "")
    );
}

// As ui_util.is_user_said_paragraph: the "@Hamlet said:" line
// above a quote.
function is_user_said_paragraph(element: Element): boolean {
    const mentions = element.querySelectorAll(".user-mention");
    const message_links = [...element.querySelectorAll("a[href]")].filter((link) =>
        is_message_link(link.getAttribute("href") ?? ""),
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

// As ui_util.potentially_collapse_quotes: quotes become "[…]",
// unless the message is nothing but quotes.
function collapse_quotes(content: Element): void {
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
// math as its LaTeX, quotes collapsed and spoilers hidden.
function content_text(html: string): {text: string; has_file: boolean} {
    const content = new DOMParser().parseFromString(html, "text/html").body;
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
    collapse_quotes(content);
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
    return {text: content.textContent ?? "", has_file};
}

export function message_text(
    message: Pick<Message, "content" | "is_me_message" | "sender_full_name">,
): string {
    const {text, has_file} = content_text(message.content);
    if (text.trim() === "" && has_file) {
        return $t({defaultMessage: "(attached file)"});
    }
    if (message.is_me_message) {
        // "/me waves" reads "King Hamlet waves".
        return message.sender_full_name + text.slice(3);
    }
    return text;
}
