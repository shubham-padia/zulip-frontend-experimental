// A long press with a finger, as Zulip's click_handlers.ts
// initialize_long_tap: a touch that stays on the screen, without
// moving, for LONG_PRESS_MS. A touch screen has no hover, so this is
// how it opens a message's actions, and shows a control's tooltip.

export const LONG_PRESS_MS = 750;
// A finger jitters a little even when held still; a move further than
// this is a scroll.
export const LONG_PRESS_SLOP_PX = 10;

// What a long press is not on: links, controls and media, whose long
// presses are the browser's, such as to open a link in a new tab.
const OWN_LONG_PRESS_SELECTOR = "a, button, input, textarea, summary, img, video, [role='button']";

// Watches root for long presses on the elements that match selector,
// except on what matches `except` inside of them, and calls
// on_long_press with the one pressed. A long press does
// not also click, and keeps the browser from showing its own menu.
// Returns a function that stops watching.
export function watch_long_press(
    root: HTMLElement,
    selector: string,
    on_long_press: (target: HTMLElement) => void,
    except = OWN_LONG_PRESS_SELECTOR,
): () => void {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let start: {x: number; y: number; time: number; target: HTMLElement} | undefined;
    // From the touch's start until the next click, while the touch is
    // a long press of ours.
    let pressing = false;
    let fired = false;

    function cancel(): void {
        clearTimeout(timer);
        timer = undefined;
        start = undefined;
    }

    function fire(target: HTMLElement): void {
        cancel();
        // A held finger may have started selecting text.
        document.getSelection()?.removeAllRanges();
        on_long_press(target);
        // Not before, for a press that clicks another element.
        fired = true;
        pressing = true;
    }

    const on_pointerdown = (event: PointerEvent): void => {
        cancel();
        pressing = false;
        fired = false;
        if (event.pointerType !== "touch" || !event.isPrimary) {
            return;
        }
        if (!(event.target instanceof Element) || event.target.closest(except)) {
            return;
        }
        const target = event.target.closest<HTMLElement>(selector);
        if (target === null || !root.contains(target)) {
            return;
        }
        pressing = true;
        start = {x: event.clientX, y: event.clientY, time: event.timeStamp, target};
        timer = setTimeout(() => {
            fire(target);
        }, LONG_PRESS_MS);
    };
    const on_pointermove = (event: PointerEvent): void => {
        if (
            start !== undefined &&
            Math.hypot(event.clientX - start.x, event.clientY - start.y) > LONG_PRESS_SLOP_PX
        ) {
            cancel();
            pressing = false;
        }
    };
    const on_pointerup = (event: PointerEvent): void => {
        // While the page is busy, the browser handles the finger's lift
        // before a timer that ran out earlier.
        if (
            start !== undefined &&
            event.type === "pointerup" &&
            event.timeStamp - start.time >= LONG_PRESS_MS
        ) {
            fire(start.target);
            return;
        }
        cancel();
        if (!fired) {
            pressing = false;
        }
    };
    const on_contextmenu = (event: Event): void => {
        if (pressing) {
            event.preventDefault();
        }
    };
    const on_click = (event: MouseEvent): void => {
        // A click from the keyboard has no detail, and is never the
        // long press's own.
        if (fired && event.detail > 0) {
            event.preventDefault();
            event.stopPropagation();
        }
        fired = false;
        pressing = false;
    };

    root.addEventListener("pointerdown", on_pointerdown);
    root.addEventListener("pointermove", on_pointermove);
    root.addEventListener("pointerup", on_pointerup);
    // The browser cancels a touch that becomes a scroll.
    root.addEventListener("pointercancel", on_pointerup);
    root.addEventListener("contextmenu", on_contextmenu);
    // The click after a long press lands wherever the finger lifted,
    // such as on the menu the press opened.
    window.addEventListener("click", on_click, {capture: true});
    return () => {
        cancel();
        root.removeEventListener("pointerdown", on_pointerdown);
        root.removeEventListener("pointermove", on_pointermove);
        root.removeEventListener("pointerup", on_pointerup);
        root.removeEventListener("pointercancel", on_pointerup);
        root.removeEventListener("contextmenu", on_contextmenu);
        window.removeEventListener("click", on_click, {capture: true});
    };
}
