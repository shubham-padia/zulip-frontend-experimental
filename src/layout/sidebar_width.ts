// The width of the left sidebar, which the user can change by dragging
// its edge.

import {createSignal} from "solid-js";

import {change_layout_around_feed} from "../message_feed/feed_place.ts";
import {load_left_sidebar_width, save_left_sidebar_width} from "../storage/sidebar_storage.ts";
import {clamp} from "../util.ts";

// All in pixels at the default font size, so that the sidebar still
// grows with the text.
export const MIN_SIDEBAR_WIDTH = 200;
export const MAX_SIDEBAR_WIDTH = 480;
// As --open-left-sidebar-width in app_variables.css.
export const DEFAULT_SIDEBAR_WIDTH = 268;
// A small window leaves room for the messages.
export const MAX_WINDOW_SHARE = 0.45;

export type SidebarWidth = {
    // Undefined for the default.
    chosen: () => number | undefined;
    // For --open-left-sidebar-width, or undefined for the default.
    css: () => string | undefined;
    set: (width: number | undefined) => void;
    // Remembers the width, once a drag is over.
    save: () => void;
};

function valid_width(width: number | undefined): number | undefined {
    return width === undefined
        ? undefined
        : clamp(Math.round(width), MIN_SIDEBAR_WIDTH, MAX_SIDEBAR_WIDTH);
}

export function create_sidebar_width(): SidebarWidth {
    const [chosen, set_chosen] = createSignal(valid_width(load_left_sidebar_width()));
    return {
        chosen,
        css() {
            const width = chosen();
            return width === undefined
                ? undefined
                : `min(calc(var(--scaled-px) * ${width}), ${MAX_WINDOW_SHARE * 100}vw)`;
        },
        set(width) {
            const next = valid_width(width);
            if (next !== chosen()) {
                change_layout_around_feed(() => {
                    set_chosen(next);
                });
            }
        },
        save() {
            save_left_sidebar_width(chosen());
        },
    };
}
