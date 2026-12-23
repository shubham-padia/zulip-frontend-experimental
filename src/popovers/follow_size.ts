// Places a popover again whenever it changes size, or the window does,
// as when a phone is turned or its keyboard opens. Content that loads
// late, such as the emoji, makes a popover taller than what its first
// place had room for. A question that takes the place of a menu makes
// it shorter, and its menu may have opened above the anchor. Returns
// what ends this.
export function follow_size(popover: HTMLElement, place: () => void): () => void {
    // The unit tests' jsdom has no ResizeObserver.
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(place);
    observer?.observe(popover);
    window.addEventListener("resize", place);
    return () => {
        observer?.disconnect();
        window.removeEventListener("resize", place);
    };
}
