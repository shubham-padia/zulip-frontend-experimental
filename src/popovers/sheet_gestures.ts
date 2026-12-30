// How a phone closes a sheet, besides a tap outside it: a swipe down,
// which the sheet follows, and Android's Back button or gesture.

import {is_touch_screen} from "../layout/media_query.ts";

import {is_sheet_mode} from "./popover_sheet.ts";

// A finger that moves less may still be a tap.
const SLOP_PX = 8;
// A swipe closes the sheet from this far, or if it is this fast.
const CLOSING_DISTANCE_PX = 80;
const CLOSING_SPEED_PX_PER_MS = 0.5;

// Not in TypeScript's DOM library yet. Firefox and Safari do not have
// it, and neither do the unit tests; Escape and a tap outside close
// the sheet there.
declare const CloseWatcher: (new () => EventTarget & {destroy: () => void}) | undefined;

// Whether a downward move there belongs to the page: a field, or
// something that is not scrolled to its top.
function keeps_swipe(target: EventTarget | null, sheet: HTMLElement): boolean {
    if (!(target instanceof Element)) {
        return true;
    }
    if (target.closest("input, textarea, select") !== null) {
        return true;
    }
    let element: Element | null = target;
    while (element !== null) {
        if (element.scrollTop > 0) {
            return true;
        }
        element = element === sheet ? null : element.parentElement;
    }
    return false;
}

function watch_swipe_down(sheet: HTMLElement, close: () => void): () => void {
    let start: {x: number; y: number; time: number} | undefined;
    let distance = 0;

    function reset(): void {
        start = undefined;
        distance = 0;
        sheet.style.removeProperty("translate");
    }

    const on_touchstart = (event: TouchEvent): void => {
        reset();
        const [touch] = event.touches;
        if (
            touch !== undefined &&
            event.touches.length === 1 &&
            is_sheet_mode() &&
            !keeps_swipe(event.target, sheet)
        ) {
            start = {x: touch.clientX, y: touch.clientY, time: event.timeStamp};
        }
    };
    const on_touchmove = (event: TouchEvent): void => {
        const [touch] = event.touches;
        if (start === undefined || touch === undefined) {
            return;
        }
        const down = touch.clientY - start.y;
        if (distance === 0) {
            const sideways = Math.abs(touch.clientX - start.x);
            if (down < -SLOP_PX || sideways > SLOP_PX) {
                // A scroll, or no swipe at all.
                start = undefined;
                return;
            }
            if (down <= SLOP_PX) {
                return;
            }
        }
        // The sheet moves with the finger, not its content.
        if (event.cancelable) {
            event.preventDefault();
        }
        distance = Math.max(1, down - SLOP_PX);
        sheet.style.setProperty("translate", `0 ${distance}px`);
    };
    const on_touchend = (event: TouchEvent): void => {
        if (start === undefined) {
            return;
        }
        const speed = distance / Math.max(1, event.timeStamp - start.time);
        const closes = distance >= CLOSING_DISTANCE_PX || speed >= CLOSING_SPEED_PX_PER_MS;
        if (event.type === "touchend" && closes) {
            start = undefined;
            close();
        } else {
            reset();
        }
    };

    sheet.addEventListener("touchstart", on_touchstart, {passive: true});
    sheet.addEventListener("touchmove", on_touchmove, {passive: false});
    sheet.addEventListener("touchend", on_touchend);
    sheet.addEventListener("touchcancel", on_touchend);
    return () => {
        // Some menus keep their element, and open it again.
        reset();
        sheet.removeEventListener("touchstart", on_touchstart);
        sheet.removeEventListener("touchmove", on_touchmove);
        sheet.removeEventListener("touchend", on_touchend);
        sheet.removeEventListener("touchcancel", on_touchend);
    };
}

// Watches for Android's Back while something is open, which otherwise
// closes the dialog around it, or leaves the view. On a tablet or a
// phone held sideways, what is open may be no sheet. Returns a
// function that stops watching.
export function watch_back(close: () => void): () => void {
    if (typeof CloseWatcher === "undefined" || !(is_sheet_mode() || is_touch_screen())) {
        return () => undefined;
    }
    const watcher = new CloseWatcher();
    watcher.addEventListener("close", close);
    return () => {
        watcher.removeEventListener("close", close);
        watcher.destroy();
    };
}

// Watches a popover that has opened for what closes a sheet, while it
// is one. Returns a function that stops watching.
export function watch_sheet_closing(sheet: HTMLElement, close: () => void): () => void {
    const stop_swipe = watch_swipe_down(sheet, close);
    const stop_back = watch_back(close);
    return () => {
        stop_swipe();
        stop_back();
    };
}
