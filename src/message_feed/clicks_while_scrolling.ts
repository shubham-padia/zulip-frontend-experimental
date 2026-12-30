// While the feed scrolls, and for a moment after, virtua keeps its rows
// from the pointer, which makes scrolling faster. The browser gives a
// press meanwhile to the list, not to what the user pressed, and the
// click that follows would do nothing.

// Gives such clicks to what was pressed, until the returned function
// runs.
export function pass_on_clicks_while_scrolling(scroller: HTMLElement): () => void {
    let pressed: Element | null = null;
    const on_pointerdown = (event: PointerEvent): void => {
        pressed = null;
        const content = scroller.firstElementChild;
        if (
            event.target === scroller &&
            content instanceof HTMLElement &&
            content.style.pointerEvents === "none"
        ) {
            // The list sets it again when it next starts to scroll.
            content.style.pointerEvents = "";
            pressed = document.elementFromPoint(event.clientX, event.clientY);
        }
    };
    const on_click = (event: MouseEvent): void => {
        // Not if the feed scrolled on, as the user meant what was there.
        if (
            event.target === scroller &&
            pressed !== null &&
            pressed !== scroller &&
            pressed === document.elementFromPoint(event.clientX, event.clientY)
        ) {
            event.stopPropagation();
            pressed.dispatchEvent(new MouseEvent("click", event));
        }
        pressed = null;
    };
    scroller.addEventListener("pointerdown", on_pointerdown);
    scroller.addEventListener("click", on_click);
    return () => {
        scroller.removeEventListener("pointerdown", on_pointerdown);
        scroller.removeEventListener("click", on_click);
    };
}
