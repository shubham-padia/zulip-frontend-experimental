// The v key, as zulip/zulip's lightbox.show_from_selected_message
// (Apache-2.0): it opens the lightbox on the selected message's first
// image or video, or else on the nearest one before it, or else
// after it, among the messages the feed shows.

import type {AppActions, AppState} from "../state/types.ts";

import {open_lightbox} from "./lightbox.tsx";
import {LIGHTBOX_MEDIA_SELECTOR, collect_lightbox_media} from "./lightbox_media.ts";

function first_media(row: Element): HTMLImageElement | HTMLVideoElement | undefined {
    const element = row.querySelector(LIGHTBOX_MEDIA_SELECTOR);
    return element instanceof HTMLImageElement || element instanceof HTMLVideoElement
        ? element
        : undefined;
}

export function media_near_message(
    message_id: number,
): HTMLImageElement | HTMLVideoElement | undefined {
    const selected = document.querySelector(
        `.message-feed-list .message-row[data-message-id="${CSS.escape(String(message_id))}"]`,
    );
    const feed = selected?.closest(".message-feed-list");
    if (selected === null || feed === null || feed === undefined) {
        return undefined;
    }
    const rows = [...feed.querySelectorAll(".message-row[data-message-id]")];
    const index = rows.indexOf(selected);
    const ordered = [...rows.slice(0, index + 1).toReversed(), ...rows.slice(index + 1)];
    for (const row of ordered) {
        const media = first_media(row);
        if (media !== undefined) {
            return media;
        }
    }
    return undefined;
}

// Whether there was an image or video to show.
export function show_lightbox_near_message(
    message_id: number,
    state: AppState,
    actions: Pick<AppActions, "get_upload_url">,
): boolean {
    const media = media_near_message(message_id);
    if (media === undefined) {
        return false;
    }
    open_lightbox({
        ...collect_lightbox_media(media),
        get_upload_url: actions.get_upload_url,
        sender_full_name(element) {
            const id = element.closest<HTMLElement>("[data-message-id]")?.dataset["messageId"];
            const message = id === undefined ? undefined : state.messages[Number(id)];
            if (message === undefined) {
                return undefined;
            }
            return state.users[message.sender_id]?.full_name ?? message.sender_full_name;
        },
    });
    return true;
}
