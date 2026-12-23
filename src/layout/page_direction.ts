// The direction of the page, for what CSS's logical properties can't
// mirror in a right-to-left language: arrow keys, and what is placed
// from its anchor's position in the window.

export function is_page_rtl(): boolean {
    return document.documentElement.dir === "rtl";
}

// The key, with the left and right arrows swapped on a right-to-left
// page, where the next item is to the left. For moves between items
// in reading order, not for text, where the browser moves the cursor.
export function reading_order_key(key: string): string {
    if (is_page_rtl()) {
        if (key === "ArrowLeft") {
            return "ArrowRight";
        }
        if (key === "ArrowRight") {
            return "ArrowLeft";
        }
    }
    return key;
}

// On a right-to-left page, a name written left to right would take the
// "#" and ">" beside it along. For text that can hold no markup, these
// are Unicode's characters for an isolated part.
export function isolated_name(name: string): string {
    return is_page_rtl() ? `\u{2068}${name}\u{2069}` : name;
}

// The left of something of this width that lines up with the anchor's
// start or end edge, kept this far inside the window.
export function aligned_left(
    anchor: {left: number; right: number},
    width: number,
    edge: "start" | "end",
    window_edge_px: number,
): number {
    const at_left = (edge === "start") !== is_page_rtl();
    const left = at_left ? anchor.left : anchor.right - width;
    return Math.max(window_edge_px, Math.min(left, window.innerWidth - width - window_edge_px));
}
