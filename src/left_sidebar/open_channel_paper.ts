// The open channel lies on a piece of paper that is joined with the
// page beside the sidebar. A scrollbar that takes room of its own would
// part the two, and nothing that scrolls can be drawn under it. So the
// scroller's own background, which can, goes on with the paper there.

// How far the paper reaches above and below the channel's rows, as
// .channel-item-open::before.
const PAPER_EDGE_PX = 6;

export function place_paper_under_scrollbar(scroller: HTMLElement): void {
    const channel = scroller.querySelector(".channel-item-open");
    if (channel === null || scroller.offsetWidth === scroller.clientWidth) {
        scroller.style.removeProperty("--paper-under-scrollbar-height");
        return;
    }
    const rect = channel.getBoundingClientRect();
    // The heading that stays at the top covers the paper that scrolls
    // under it.
    const heading_bottom =
        channel
            .closest(".left-sidebar-section")
            ?.querySelector(".left-sidebar-section-header")
            ?.getBoundingClientRect().bottom ?? -Infinity;
    const top = Math.max(rect.top - PAPER_EDGE_PX, heading_bottom);
    const height = Math.max(0, rect.bottom + PAPER_EDGE_PX - top);
    scroller.style.setProperty(
        "--paper-under-scrollbar-top",
        `${top - scroller.getBoundingClientRect().top}px`,
    );
    scroller.style.setProperty("--paper-under-scrollbar-height", `${height}px`);
}
