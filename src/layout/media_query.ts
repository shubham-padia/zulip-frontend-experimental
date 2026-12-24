import type {Accessor} from "solid-js";
import {createEffect, createMemo, createSignal} from "solid-js";

import type {SettingsData} from "../settings/settings_data.ts";

import {min_width_query, user_font_size_px} from "./information_density.ts";

// Whether the window matches a media query, such as
// "(width >= 768px)", following changes of the window and the query.
export function create_media_query(query: Accessor<string>): Accessor<boolean> {
    // The unit tests' jsdom has no matchMedia.
    if (typeof window.matchMedia !== "function") {
        return () => false;
    }
    const media_query_list = createMemo(() => window.matchMedia(query()));
    const [change_count, set_change_count] = createSignal(0);
    createEffect(media_query_list, (list) => {
        const on_change = (): void => {
            set_change_count((count) => count + 1);
        };
        list.addEventListener("change", on_change);
        return () => {
            list.removeEventListener("change", on_change);
        };
    });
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

// Whether the header over a conversation's messages has two lines, as
// on a phone. Keep in sync with recipient_header.css.
export function has_two_line_headers(): boolean {
    return typeof window.matchMedia === "function" && window.matchMedia("(width < 577px)").matches;
}

// Whether the channels and groups overlays have room for what is open
// beside their list. Keep in sync with their style sheets.
export function overlay_shows_both_panes(settings_data: SettingsData): boolean {
    return (
        typeof window.matchMedia !== "function" ||
        window.matchMedia(min_width_query(800, user_font_size_px(settings_data))).matches
    );
}

// Whether to leave out animations.
export function prefers_reduced_motion(): boolean {
    return (
        typeof window.matchMedia !== "function" ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
}
