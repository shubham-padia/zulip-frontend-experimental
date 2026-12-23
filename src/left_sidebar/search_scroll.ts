// Where the left sidebar scrolls to when its search changes.

import {createEffect} from "solid-js";

// As in Zulip, a new search starts at the top of the sidebar, and
// clearing it goes back to where the user was.
export function use_search_scroll(
    get_scroller: () => HTMLElement | undefined,
    term: () => string,
): void {
    let scroll_before_search = 0;
    createEffect(
        term,
        (term, previous = "") => {
            const scroller = get_scroller();
            if (scroller === undefined) {
                return;
            }
            if (term === "") {
                scroller.scrollTop = scroll_before_search;
                return;
            }
            if (previous === "") {
                scroll_before_search = scroller.scrollTop;
            }
            scroller.scrollTop = 0;
        },
        {defer: true},
    );
}
