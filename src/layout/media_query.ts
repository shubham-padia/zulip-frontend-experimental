import type {Accessor} from "solid-js";
import {createSignal, onSettled} from "solid-js";

// Whether the window matches a media query, such as
// "(width >= 768px)", following changes.
export function create_media_query(query: string): Accessor<boolean> {
    // The unit tests' jsdom has no matchMedia.
    if (typeof window.matchMedia !== "function") {
        return () => false;
    }
    const media_query_list = window.matchMedia(query);
    const [matches, set_matches] = createSignal(media_query_list.matches);
    onSettled(() => {
        const on_change = (event: MediaQueryListEvent): void => {
            set_matches(event.matches);
        };
        media_query_list.addEventListener("change", on_change);
        return () => {
            media_query_list.removeEventListener("change", on_change);
        };
    });
    return matches;
}

// Whether the screen is a touch screen, as a phone's or a tablet's,
// whose pointer is a finger that cannot hover.
export function is_touch_screen(): boolean {
    return (
        typeof window.matchMedia === "function" &&
        window.matchMedia("(hover: none) and (pointer: coarse)").matches
    );
}

// Whether to leave out animations.
export function prefers_reduced_motion(): boolean {
    return (
        typeof window.matchMedia !== "function" ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
}
