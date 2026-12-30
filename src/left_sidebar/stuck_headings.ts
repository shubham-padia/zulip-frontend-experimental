// Marks the left sidebar once it is scrolled, for the fade at its top,
// and the section headings that stay there, for their background, adapted from zulip/zulip's
// web/src/sidebar_header_sticky_shadow.ts and stream_list.ts
// (Apache-2.0).

import {onSettled} from "solid-js";

function update_headings(scroller: HTMLElement): void {
    const has_scrolled = scroller.scrollTop > 0;
    const scroller_top = scroller.getBoundingClientRect().top;
    // Reading every place before changing any mark avoids laying out
    // the sidebar again for each heading.
    const headings = [
        ...scroller.querySelectorAll<HTMLElement>(".left-sidebar-section-header"),
    ].map((heading) => {
        const rect = heading.getBoundingClientRect();
        const sticky_top = Number.parseFloat(getComputedStyle(heading).top) || 0;
        // The next section's heading pushes this one out, over the last
        // rows of its own section, until nothing of it is left.
        const pushed_px = scroller_top + sticky_top - rect.top;
        const is_stuck = has_scrolled && pushed_px > -1 && pushed_px < Math.max(rect.height, 1);
        const rows = heading.nextElementSibling?.getBoundingClientRect();
        return {
            heading,
            is_stuck,
            is_past_rows: is_stuck && rows !== undefined && rows.bottom <= rect.bottom,
        };
    });
    scroller.toggleAttribute("data-scrolled", has_scrolled);
    for (const {heading, is_stuck, is_past_rows} of headings) {
        heading.toggleAttribute("data-stuck", is_stuck);
        heading.toggleAttribute("data-past-rows", is_past_rows);
    }
}

// Must be called in a reactive owner, which stops it when disposed.
export function use_stuck_headings(scroller: () => HTMLElement | undefined): void {
    onSettled(() => {
        const element = scroller();
        if (element === undefined) {
            return undefined;
        }
        const update = (): void => {
            update_headings(element);
        };
        element.addEventListener("scroll", update, {passive: true});
        return () => {
            element.removeEventListener("scroll", update);
        };
    });
}
