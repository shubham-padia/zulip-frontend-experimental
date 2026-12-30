// The message that an image or video in the lightbox comes from: who
// wrote what with it, and answering it.

import {reply_options} from "../compose/compose_reply.ts";
import {compose_controller} from "../compose/compose_state.ts";
import {reply_blocked_reason} from "../compose/reply_permission.ts";
import {is_same_day} from "../dates.ts";
import {feed_selection} from "../message_feed/message_selection.ts";
import {format_message_time, format_recipient_date} from "../message_feed/time_format.ts";
import {sorted_other_user_ids} from "../people.ts";
import {is_on_own_line} from "../rendered_markdown/file_tiles.ts";
import {message_text} from "../rendered_markdown/message_text.ts";
import type {AppState, Message} from "../state/types.ts";

import type {LightboxMedia} from "./lightbox_media.ts";

// Undefined for a preview outside a message, such as a draft's.
export function message_of_media(media: LightboxMedia, state: AppState): Message | undefined {
    return media.message_id === undefined ? undefined : state.messages[media.message_id];
}

// The time of a message of today, or else the day.
export function sent_time(message: Message, now: Date, twenty_four_hour_time: boolean): string {
    return is_same_day(new Date(message.timestamp * 1000), now)
        ? format_message_time(message.timestamp, twenty_four_hour_time)
        : format_recipient_date(message.timestamp, now, false).text;
}

// The line that says whose words a quote has, such as "@Hamlet said:".
function is_quote_author(element: Element | null): element is Element {
    return (
        element?.tagName === "P" &&
        element.querySelector(".user-mention") !== null &&
        element.querySelector("a[href*='/near/']") !== null &&
        element.textContent.trimEnd().endsWith(":")
    );
}

// The sender's own words on one line, without quotes and the names of
// the media, which the lightbox shows itself. Empty if there are none.
export function words_beside_media(message: Message): string {
    const content = new DOMParser().parseFromString(message.content, "text/html").body;
    const previews = [
        ...content.querySelectorAll(".message_inline_image, .message_embed, img.inline-image"),
    ];
    const urls = new Set(
        previews.map((preview) =>
            (preview.querySelector("a") ?? preview.closest("a"))?.getAttribute("href"),
        ),
    );
    for (const link of content.querySelectorAll("a")) {
        if (urls.has(link.getAttribute("href")) && is_on_own_line(link)) {
            link.remove();
        }
    }
    for (const preview of previews) {
        preview.remove();
    }
    for (const quote of content.querySelectorAll("blockquote")) {
        if (is_quote_author(quote.previousElementSibling)) {
            quote.previousElementSibling.remove();
        }
        quote.remove();
    }
    return message_text({...message, content: content.innerHTML})
        .replaceAll(/\s+/g, " ")
        .trim();
}

// Whether the message can be answered from the lightbox. Not from one
// over another dialog, such as a message's edit history, which would
// cover the compose box.
export function offers_reply(media: LightboxMedia, message: Message, state: AppState): boolean {
    return !state.is_spectator && !message.is_local_echo && !media.is_in_dialog;
}

// Why the user may not write to the message's conversation, if so.
export function reply_to_message_blocked_reason(
    message: Message,
    state: AppState,
): string | undefined {
    return reply_blocked_reason(
        message.type === "private"
            ? {
                  kind: "dm",
                  user_ids: sorted_other_user_ids(message.recipient_ids, state.current_user_id),
              }
            : {kind: "topic", channel_id: message.stream_id, topic: message.topic},
        state,
    );
}

// As the feed's own reply action.
export function reply_to_message(message: Message, state: AppState): void {
    feed_selection(state).read(message.id);
    compose_controller(state).request({
        kind: "start",
        options: reply_options(message, "conversation", state.current_user_id),
    });
}
