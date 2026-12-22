// Keeping the reader's place while the layout around a message feed
// changes, such as when a sidebar shows or hides: messages wrap
// differently at another width, which would move the one being read.
// As toggle_sidebar_preserving_selected_row_offset in zulip/zulip's
// web/src/sidebar_ui.ts (Apache-2.0).

import {flush} from "solid-js";

// Notes where the feed's selected message is. The returned function,
// for after the change, puts it back there.
export type HoldFeedPlace = () => (() => void) | undefined;

const feeds = new Set<HoldFeedPlace>();

// Returns a function that removes the feed.
export function register_feed_place(hold: HoldFeedPlace): () => void {
    feeds.add(hold);
    return () => {
        feeds.delete(hold);
    };
}

// Makes a change of the layout, with the feed's place kept.
export function change_layout_around_feed(change: () => void): void {
    const restorers = [...feeds].map((hold) => hold());
    change();
    flush();
    for (const restore of restorers) {
        restore?.();
    }
}
