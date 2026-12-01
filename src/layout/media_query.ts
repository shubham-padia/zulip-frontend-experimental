import type {Accessor} from "solid-js";
import {createSignal, onSettled} from "solid-js";

// Whether the window matches a media query, such as
// "(width >= 768px)", following changes to the window's size.
export function create_media_query(query: string): Accessor<boolean> {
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
