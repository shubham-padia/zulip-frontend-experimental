// The empty space of a feed whose messages do not fill it. The
// messages sit at the bottom, and notices about the whole feed move up
// by this much, to stay at the top.

export const EMPTY_SPACE_PROPERTY = "--message-feed-empty-space";

// Keeps the property up to date on the list's scroller, until the
// returned function runs.
export function track_empty_space(scroller: HTMLElement): () => void {
    const content = scroller.firstElementChild;
    if (!(content instanceof HTMLElement)) {
        return () => undefined;
    }
    const update = (): void => {
        const space = Math.max(
            0,
            scroller.getBoundingClientRect().height - content.getBoundingClientRect().height,
        );
        scroller.style.setProperty(EMPTY_SPACE_PROPERTY, `${space}px`);
    };
    const resize_observer = new ResizeObserver(update);
    resize_observer.observe(scroller);
    // The list sets the content's height in its style while it handles
    // the resizes of its items. A ResizeObserver for the content would
    // hear of that a frame late.
    const style_observer = new MutationObserver(update);
    style_observer.observe(content, {attributeFilter: ["style"]});
    update();
    return () => {
        resize_observer.disconnect();
        style_observer.disconnect();
    };
}
