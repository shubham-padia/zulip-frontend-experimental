// The images and videos of all messages that a feed has loaded, which
// the lightbox goes through, as in the web app. The feed draws only
// the messages near the screen, so those of the others come from
// their content.

import {createContext, useContext} from "solid-js";
import type {Accessor} from "solid-js";

import {is_user_muted} from "../muted_users.ts";
import {content_context} from "../rendered_markdown/content_context.ts";
import {postprocess_content} from "../rendered_markdown/postprocess_content.ts";
import type {AppState} from "../state/types.ts";

import {LIGHTBOX_MEDIA_SELECTOR} from "./lightbox_media.ts";
import type {MediaElement} from "./lightbox_media.ts";

// The messages of the feed around some content, in their order.
// Undefined outside a feed.
export const FeedMessageIdsContext = createContext<Accessor<readonly number[]> | null>(null);

export function use_feed_message_ids(): Accessor<readonly number[]> | null {
    return useContext(FeedMessageIdsContext);
}

function drawn_message(message_id: number): Element | null {
    return document.querySelector(
        `.message-feed-list .message-row[data-message-id="${CSS.escape(String(message_id))}"]`,
    );
}

// A message that the feed has not drawn, as far as the lightbox needs
// it. It stays in the template's own document, where nothing loads.
function undrawn_message(message_id: number, state: AppState): Element | undefined {
    const message = state.messages[message_id];
    if (
        message === undefined ||
        !/<(?:img|video)\b/.test(message.content) ||
        is_user_muted(state, message.sender_id)
    ) {
        return undefined;
    }
    const {fragment} = postprocess_content(message.content, content_context(state));
    const row = fragment.ownerDocument.createElement("div");
    row.dataset["messageId"] = String(message_id);
    row.append(fragment);
    return row;
}

// By message, in the order of the feed, without those that have none.
export function collect_feed_media(
    message_ids: readonly number[],
    state: AppState,
): Map<number, MediaElement[]> {
    const media = new Map<number, MediaElement[]>();
    for (const message_id of message_ids) {
        const message = drawn_message(message_id) ?? undrawn_message(message_id, state);
        const elements = [
            ...(message?.querySelectorAll<MediaElement>(LIGHTBOX_MEDIA_SELECTOR) ?? []),
        ];
        if (elements.length > 0) {
            media.set(message_id, elements);
        }
    }
    return media;
}
