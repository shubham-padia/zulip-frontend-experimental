// When the feed shows its "Scroll to bottom" button, as zulip/zulip's
// web/src/scroll_to_bottom_button.ts (Apache-2.0) decides: once the
// user scrolls up, other than with the keyboard, until the feed is at
// its bottom, a key is pressed, or a few seconds pass without the
// pointer on the button.

import type {Accessor} from "solid-js";
import {createSignal} from "solid-js";

const HIDE_CHECK_INTERVAL_MS = 3000;

export type ScrollToBottomButton = {
    shown: Accessor<boolean>;
    // The user scrolled the feed with the mouse, a touch or the
    // scroll bar. above_bottom is whether the feed's newest message
    // is out of view, or not loaded.
    note_user_scroll: (above_bottom: boolean) => void;
    // The feed scrolled otherwise, or its content changed.
    update: (above_bottom: boolean) => void;
    hide: () => void;
    dispose: () => void;
};

export function create_scroll_to_bottom_button(options: {
    is_hovered: () => boolean;
}): ScrollToBottomButton {
    const [shown, set_shown] = createSignal(false);
    let is_shown = false;
    let hide_timer: ReturnType<typeof setInterval> | undefined;

    function stop_hide_timer(): void {
        clearInterval(hide_timer);
        hide_timer = undefined;
    }
    function hide(): void {
        stop_hide_timer();
        is_shown = false;
        set_shown(false);
    }
    // Checks every few seconds, to give the user time to reach the
    // button.
    function hide_once_not_hovered(): void {
        hide_timer ??= setInterval(() => {
            if (!options.is_hovered()) {
                hide();
            }
        }, HIDE_CHECK_INTERVAL_MS);
    }

    return {
        shown,
        note_user_scroll(above_bottom) {
            if (!above_bottom) {
                hide();
                return;
            }
            is_shown = true;
            set_shown(true);
            stop_hide_timer();
            hide_once_not_hovered();
        },
        update(above_bottom) {
            if (!above_bottom) {
                hide();
            } else if (is_shown) {
                hide_once_not_hovered();
            }
        },
        hide,
        dispose: stop_hide_timer,
    };
}
