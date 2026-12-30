// Where toasts go: just above the message box, open or closed, and
// centered on it. In a view without one, at the end of the view.

function visible_rect(selector: string): DOMRect | undefined {
    const rect = document.querySelector(selector)?.getBoundingClientRect();
    return rect === undefined || rect.height === 0 ? undefined : rect;
}

// Keeps the toasts there, until the returned function is called.
export function follow_message_box(stack: HTMLElement): () => void {
    const page = document.documentElement;
    function place(): void {
        const box = visible_rect(".compose-area");
        const column = visible_rect(".app-main-column");
        const across = box ?? column;
        if (across !== undefined) {
            stack.style.setProperty("left", `${across.left}px`);
            stack.style.setProperty("right", `${window.innerWidth - across.right}px`);
        }
        const bottom = box?.top ?? column?.bottom;
        if (bottom !== undefined) {
            stack.style.setProperty("--height-below-toasts", `${window.innerHeight - bottom}px`);
        }
        page.style.setProperty("--height-of-toasts", `${stack.offsetHeight}px`);
    }
    // The box of the next view is there a frame after the URL changes.
    let frame: number | undefined;
    function place_soon(): void {
        frame ??= requestAnimationFrame(() => {
            frame = undefined;
            observe();
            place();
        });
    }
    // The unit tests' jsdom has none.
    const observer =
        typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(place_soon);
    // An element that is observed already stays so.
    function observe(): void {
        for (const element of [
            stack,
            ...document.querySelectorAll(".compose-area, .app-main-column"),
        ]) {
            observer?.observe(element);
        }
    }
    observe();
    place();
    window.addEventListener("hashchange", place_soon);
    window.addEventListener("resize", place_soon);
    return () => {
        observer?.disconnect();
        window.removeEventListener("hashchange", place_soon);
        window.removeEventListener("resize", place_soon);
        if (frame !== undefined) {
            cancelAnimationFrame(frame);
        }
        page.style.removeProperty("--height-of-toasts");
    };
}
