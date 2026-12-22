import type {Accessor} from "solid-js";
import {createEffect, createMemo, createSignal} from "solid-js";

// Whether the window matches a media query, such as
// "(width >= 768px)", following changes of the window and of the
// query.
export function create_media_query(query: () => string): Accessor<boolean> {
    // The unit tests' jsdom has no matchMedia.
    if (typeof window.matchMedia !== "function") {
        return () => false;
    }
    const media_query_list = createMemo(() => window.matchMedia(query()));
    const [change_count, set_change_count] = createSignal(0);
    createEffect(
        () => media_query_list(),
        (list) => {
            const on_change = (): void => {
                set_change_count((count) => count + 1);
            };
            list.addEventListener("change", on_change);
            return () => {
                list.removeEventListener("change", on_change);
            };
        },
    );
    return createMemo(() => {
        change_count();
        return media_query_list().matches;
    });
}

// Whether the screen is a touch screen, as a phone's or a tablet's,
// whose pointer is a finger that cannot hover.
export function is_touch_screen(): boolean {
    return (
        typeof window.matchMedia === "function" &&
        window.matchMedia("(hover: none) and (pointer: coarse)").matches
    );
}

// Whether the channels and groups overlays have room for what is open
// beside their list. Keep in sync with their style sheets.
export function overlay_shows_both_panes(): boolean {
    return typeof window.matchMedia !== "function" || window.matchMedia("(width >= 800px)").matches;
}

// Whether to leave out animations.
export function prefers_reduced_motion(): boolean {
    return (
        typeof window.matchMedia !== "function" ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
}
