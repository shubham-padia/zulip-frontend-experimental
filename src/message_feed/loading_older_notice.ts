// When the feed shows that it is loading older messages, as
// zulip/zulip's web/src/message_feed_loading.ts (Apache-2.0) decides:
// only while the start of the feed is in view, and then long enough to
// be read.

import type {Accessor} from "solid-js";
import {createEffect, createSignal, onCleanup} from "solid-js";

const MIN_DISPLAY_MS = 750;

export function create_loading_older_notice(options: {
    is_loading: Accessor<boolean>;
    is_at_top: Accessor<boolean>;
}): Accessor<boolean> {
    const [shown, set_shown] = createSignal(false);
    let shown_at: number | undefined;
    let hide_timer: ReturnType<typeof setTimeout> | undefined;

    function hide(): void {
        shown_at = undefined;
        set_shown(false);
    }

    createEffect(
        () => ({is_loading: options.is_loading(), is_at_top: options.is_at_top()}),
        ({is_loading, is_at_top}) => {
            clearTimeout(hide_timer);
            if (is_loading && is_at_top) {
                shown_at ??= performance.now();
                set_shown(true);
            } else if (shown_at !== undefined) {
                const remaining_ms = shown_at + MIN_DISPLAY_MS - performance.now();
                if (is_at_top && remaining_ms > 0) {
                    hide_timer = setTimeout(hide, remaining_ms);
                } else {
                    hide();
                }
            }
        },
    );
    onCleanup(() => {
        clearTimeout(hide_timer);
    });
    return shown;
}
