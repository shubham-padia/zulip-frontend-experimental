// Which new messages notify, and what their desktop notifications
// say, as in zulip/zulip's web/src/message_notifications.ts,
// stream_data.receives_notifications and alert_words.notifies
// (Apache-2.0).

import {$t, intl} from "../i18n.ts";
import {get_recipient_names} from "../people.ts";
import {emoji_code_to_text} from "../rendered_markdown/emoji.ts";
import type {AppState, Message} from "../state/types.ts";
import {get_visibility_policy} from "../state/user_topics.ts";
import {topic_display_name} from "../topics.ts";

export type NotificationState = Pick<
    AppState,
    | "current_user_id"
    | "users"
    | "channels"
    | "user_topics"
    | "user_settings"
    | "muted_user_ids"
    | "unread_message_ids"
    | "realm"
>;

// A channel's own setting, or the user's setting for all channels
// when the channel follows it.
const general_setting = {
    desktop_notifications: "enable_stream_desktop_notifications",
    audible_notifications: "enable_stream_audible_notifications",
    wildcard_mentions_notify: "wildcard_mentions_notify",
} as const;

function receives_notifications(
    state: NotificationState,
    channel_id: number,
    setting: keyof typeof general_setting,
): boolean {
    const channel = state.channels[channel_id];
    if (channel === undefined) {
        return false;
    }
    return channel[setting] ?? state.user_settings[general_setting[setting]];
}

function is_followed(state: NotificationState, message: Message): boolean {
    return (
        message.type === "stream" &&
        get_visibility_policy(state, message.stream_id, message.topic) === "followed"
    );
}

// As alert_words.notifies: the user's own alert words in their own
// messages do not notify.
function alert_word_notifies(state: NotificationState, message: Message): boolean {
    return message.sender_id !== state.current_user_id && message.has_alert_word;
}

// Whether a message may notify at all, whatever the notification
// settings say.
export function message_is_notifiable(state: NotificationState, message: Message): boolean {
    if (message.sender_id === state.current_user_id || message.is_local_echo) {
        return false;
    }
    // The server marks messages from muted users as read, so the web
    // app never notifies about them; this makes sure.
    if (state.muted_user_ids[message.sender_id] === true) {
        return false;
    }
    // Personal and group mentions notify even in muted conversations.
    if (message.is_mentioned_directly) {
        return true;
    }
    if (message.type === "private") {
        return true;
    }
    const policy = get_visibility_policy(state, message.stream_id, message.topic);
    if (policy === "followed") {
        return true;
    }
    if (policy === "muted") {
        return false;
    }
    if (state.channels[message.stream_id]?.is_muted === true && policy !== "unmuted") {
        // In a muted channel, only a wildcard mention notifies, and
        // only if the channel itself asks for wildcard mentions.
        return (
            message.is_mentioned &&
            state.channels[message.stream_id]?.wildcard_mentions_notify === true
        );
    }
    return true;
}

// The rules shared by desktop notifications and the sound, which
// differ only in their settings.
function should_notify(
    state: NotificationState,
    message: Message,
    settings: {
        channel: "desktop_notifications" | "audible_notifications";
        followed_topic: boolean;
        enabled: boolean;
    },
): boolean {
    if (
        message.type === "stream" &&
        receives_notifications(state, message.stream_id, settings.channel)
    ) {
        return true;
    }
    if (is_followed(state, message) && settings.followed_topic) {
        return true;
    }
    // The settings for wildcard mentions refine the setting for
    // personal mentions, so they apply only when it is on.
    if (!settings.enabled) {
        return false;
    }
    if (message.type === "private") {
        return true;
    }
    if (alert_word_notifies(state, message) || message.is_mentioned_directly) {
        return true;
    }
    if (!message.is_mentioned) {
        return false;
    }
    return (
        receives_notifications(state, message.stream_id, "wildcard_mentions_notify") ||
        (is_followed(state, message) &&
            state.user_settings.enable_followed_topic_wildcard_mentions_notify)
    );
}

export function should_send_desktop_notification(
    state: NotificationState,
    message: Message,
): boolean {
    return should_notify(state, message, {
        channel: "desktop_notifications",
        followed_topic: state.user_settings.enable_followed_topic_desktop_notifications,
        enabled: state.user_settings.enable_desktop_notifications,
    });
}

export function should_send_audible_notification(
    state: NotificationState,
    message: Message,
): boolean {
    // "none" turns the sound off, whatever the other settings say.
    if (state.user_settings.notification_sound === "none") {
        return false;
    }
    return should_notify(state, message, {
        channel: "audible_notifications",
        followed_topic: state.user_settings.enable_followed_topic_audible_notifications,
        enabled: state.user_settings.enable_sounds,
    });
}

// Notifications with the same key replace each other: one for each
// direct message conversation, and one for each sender in a topic.
export function notification_key(state: NotificationState, message: Message): string {
    if (message.type === "private") {
        const others = message.recipient_ids.filter((id) => id !== state.current_user_id);
        return `dm:${others.join(",")}`;
    }
    return `channel:${message.sender_id}:${message.stream_id}:${message.topic}`;
}

// The title, such as "King Hamlet (#Denmark > lunch)" or, for the
// third message the notification counts, "3 messages from King
// Hamlet (to you)". The web app builds it by concatenation too.
export function notification_title(
    state: NotificationState,
    message: Message,
    message_count: number,
): string {
    const prefix =
        message_count > 1
            ? $t(
                  {defaultMessage: "{msg_count} messages from {sender_name}"},
                  {msg_count: message_count, sender_name: message.sender_full_name},
              )
            : message.sender_full_name;
    if (message.type === "stream") {
        const channel_name = state.channels[message.stream_id]?.name ?? "";
        const topic = topic_display_name(message.topic, state.realm);
        return `${prefix} (#${channel_name} > ${topic})`;
    }
    const other_ids = message.recipient_ids.filter(
        (id) => id !== state.current_user_id && id !== message.sender_id,
    );
    if (other_ids.length === 0) {
        return `${prefix} ${$t({defaultMessage: "(to you)"})}`;
    }
    const other_names = intl.formatList(get_recipient_names(other_ids, state), {
        style: "long",
        type: "conjunction",
    });
    // As in the web app, so that the third participant shows at
    // least in part.
    if (prefix.length + other_names.length > 50) {
        return `${prefix} ${$t(
            {defaultMessage: "(to you and {participants_count} more)"},
            {participants_count: message.recipient_ids.length - 2},
        )}`;
    }
    return `${prefix} ${$t(
        {defaultMessage: "(to you and {other_participant_names})"},
        {other_participant_names: other_names},
    )}`;
}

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
        /^\d+$/.test(sections.at(-1) ?? "")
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
function notification_text(html: string): {text: string; has_file: boolean} {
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

export function notification_body(state: NotificationState, message: Message): string {
    if (message.type === "private" && !state.user_settings.pm_content_in_desktop_notifications) {
        return $t(
            {defaultMessage: "New direct message from {sender_full_name}"},
            {sender_full_name: message.sender_full_name},
        );
    }
    const {text, has_file} = notification_text(message.content);
    if (text.trim() === "" && has_file) {
        return $t({defaultMessage: "(attached file)"});
    }
    if (message.is_me_message) {
        // "/me waves" reads "King Hamlet waves".
        return message.sender_full_name + text.slice(3);
    }
    return text;
}
