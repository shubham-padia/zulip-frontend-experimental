// The open channel lies on a piece of paper that is joined with the
// page beside the sidebar. A scrollbar that takes room of its own would
// part the two, and nothing that scrolls can be drawn under it. So the
// scroller's own background, which can, goes on with the paper there.

// How far the paper reaches above and below the channel's rows, as
// .channel-item-open::before.
const PAPER_EDGE_PX = 6;
// The most that a shade at the top of the list, or below a heading that
// stays there, reaches down in left_sidebar.css.
const SHADE_PX = 16;

// Call it whenever the list scrolls or its rows move.
export function place_open_channel_paper(scroller: HTMLElement): void {
    const channel = scroller.querySelector(".channel-item-open");
    const heading = channel
        ?.closest(".left-sidebar-section")
        ?.querySelector(":scope > .left-sidebar-section-header");
    // The list is hidden while the direct messages take its place.
    if (channel === null || scroller.getClientRects().length === 0) {
        for (const marked of scroller.querySelectorAll("[data-over-paper]")) {
            marked.removeAttribute("data-over-paper");
        }
        scroller.removeAttribute("data-paper-at-top");
        scroller.removeAttribute("data-paper-at-end");
        scroller.style.removeProperty("--paper-under-scrollbar-height");
        return;
    }
    const scroller_rect = scroller.getBoundingClientRect();
    const channel_rect = channel.getBoundingClientRect();
    const paper_top = channel_rect.top - PAPER_EDGE_PX;
    const paper_bottom = channel_rect.bottom + PAPER_EDGE_PX;
    // The heading that stays at the top covers the paper that scrolls
    // under it.
    const heading_bottom = heading?.getBoundingClientRect().bottom ?? -Infinity;
    const top = Math.max(paper_top, heading_bottom);
    const height = Math.max(0, paper_bottom - top);
    const has_room_for_scrollbar = scroller.offsetWidth > scroller.clientWidth;

    // What is right above the paper, or covers a part of it, casts no
    // shade on it.
    const is_over_paper = (bottom: number): boolean =>
        paper_top < bottom + SHADE_PX && paper_bottom > bottom;
    const headings = [...scroller.querySelectorAll(".left-sidebar-section-header")].map(
        (element) => ({element, is_over: is_over_paper(element.getBoundingClientRect().bottom)}),
    );
    for (const {element, is_over} of headings) {
        element.toggleAttribute("data-over-paper", is_over);
    }
    scroller.toggleAttribute("data-paper-at-top", is_over_paper(scroller_rect.top));
    scroller.toggleAttribute(
        "data-paper-at-end",
        paper_top < scroller_rect.bottom && paper_bottom >= scroller_rect.bottom,
    );
    if (has_room_for_scrollbar) {
        scroller.style.setProperty("--paper-under-scrollbar-top", `${top - scroller_rect.top}px`);
        scroller.style.setProperty("--paper-under-scrollbar-height", `${height}px`);
    } else {
        scroller.style.removeProperty("--paper-under-scrollbar-height");
    }
}
