// The v key, as zulip/zulip's lightbox.show_from_selected_message
// (Apache-2.0): it opens the lightbox on the selected message's first
// image or video, or else on the nearest one before it, or else
// after it, among the messages of the feed.

import type {AppContextValue} from "../state/app_context.ts";

import {collect_feed_media} from "./feed_media.ts";
import {open_lightbox} from "./lightbox.tsx";
import {collect_lightbox_media} from "./lightbox_media.ts";

// Whether there was an image or video to show.
export function show_lightbox_near_message(
    message_id: number,
    message_ids: readonly number[],
    app: AppContextValue,
): boolean {
    const feed_media = collect_feed_media(message_ids, app.state);
    const index = message_ids.indexOf(message_id);
    const nearest_id = [
        ...message_ids.slice(0, index + 1).toReversed(),
        ...message_ids.slice(index + 1),
    ].find((id) => feed_media.has(id));
    const media = nearest_id === undefined ? undefined : feed_media.get(nearest_id)?.[0];
    if (media === undefined) {
        return false;
    }
    open_lightbox(collect_lightbox_media(media, feed_media.values().toArray().flat()), app);
    return true;
}
