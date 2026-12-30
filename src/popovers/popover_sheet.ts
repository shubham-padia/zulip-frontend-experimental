// Popovers on narrow screens. As Zulip's popover_menus.ts shows its
// popovers as overlays below its md breakpoint, a popover there
// leaves its anchor and becomes a sheet along the bottom of the
// window, over a scrim. Every popover places itself through
// place_popover, so that they all share this behavior.

import "./popover.css";
import {follow_size} from "./follow_size.ts";
import "./popover_sheet.css";

// Zulip's md breakpoint, below which the left sidebar is an overlay
// too.
const WIDE_SCREEN_QUERY = "(width >= 768px)";

// The inline styles a popover sets to sit by its anchor.
const ANCHORED_PROPERTIES = [
    "left",
    "top",
    "right",
    "bottom",
    "transform-origin",
    "min-height",
    "--popover-room",
];

// The open popovers, by what places each by its anchor.
const open_popovers = new Map<HTMLElement, () => void>();
// What ends following the size of each.
const size_followers = new Map<HTMLElement, () => void>();
let wide_screen: MediaQueryList | undefined;
let scrim: HTMLElement | undefined;

function wide_screen_query(): MediaQueryList | undefined {
    // The unit tests' jsdom has no matchMedia; its window is wide.
    if (wide_screen === undefined && typeof window.matchMedia === "function") {
        wide_screen = window.matchMedia(WIDE_SCREEN_QUERY);
        // A window that crosses the breakpoint places its open
        // popovers again.
        wide_screen.addEventListener("change", () => {
            for (const [element, place_anchored] of open_popovers) {
                place_popover(element, place_anchored);
            }
        });
    }
    return wide_screen;
}

// Whether popovers show as sheets, on a screen narrower than Zulip's
// md breakpoint.
export function is_sheet_mode(): boolean {
    const query = wide_screen_query();
    return query !== undefined && !query.matches;
}

// Keeps the rest of a tap outside a sheet, which has closed it by now,
// from what was under the finger, such as a link.
let stop_ignoring_tap: (() => void) | undefined;
export function ignore_rest_of_tap(): void {
    stop_ignoring_tap?.();
    const listeners = new AbortController();
    const options = {capture: true, signal: listeners.signal};
    const stop = (): void => {
        listeners.abort();
        stop_ignoring_tap = undefined;
    };
    const ignore = (event: MouseEvent): void => {
        event.preventDefault();
        event.stopPropagation();
        if (event.type === "click") {
            stop();
        }
    };
    window.addEventListener("mousedown", ignore, options);
    window.addEventListener("click", ignore, options);
    // A tap that became a scroll or a long press has no click.
    window.addEventListener("pointerdown", stop, options);
    window.addEventListener("keydown", stop, options);
    stop_ignoring_tap = stop;
}

function update_scrim(): void {
    const has_sheet = [...open_popovers.keys()].some((element) =>
        element.classList.contains("popover-sheet"),
    );
    if (has_sheet && scrim === undefined) {
        scrim = document.createElement("div");
        scrim.className = "popover-sheet-scrim";
        scrim.addEventListener("pointerdown", ignore_rest_of_tap);
        document.body.append(scrim);
    } else if (!has_sheet && scrim !== undefined) {
        scrim.remove();
        scrim = undefined;
    }
}

// Places an open popover: as a sheet on a narrow screen, else by its
// anchor, with place_anchored. Call it again whenever the popover
// should move, and end_popover once it closes.
export function place_popover(element: HTMLElement, place_anchored: () => void): void {
    open_popovers.set(element, place_anchored);
    if (!size_followers.has(element)) {
        const stop = follow_size(element, () => {
            if (!is_sheet_mode()) {
                open_popovers.get(element)?.();
            }
        });
        size_followers.set(element, stop);
    }
    if (is_sheet_mode()) {
        for (const property of ANCHORED_PROPERTIES) {
            element.style.removeProperty(property);
        }
        element.classList.add("popover-sheet");
    } else {
        element.classList.remove("popover-sheet");
        place_anchored();
    }
    update_scrim();
}

export function end_popover(element: HTMLElement): void {
    open_popovers.delete(element);
    size_followers.get(element)?.();
    size_followers.delete(element);
    element.classList.remove("popover-sheet");
    update_scrim();
}

// Focuses an opened popover's first item, for the keyboard's arrow
// keys. A sheet takes the focus itself instead, so that no item of a
// sheet a finger opened looks chosen; the arrow keys still reach the
// items from there.
export function focus_popover(element: HTMLElement, first_item: HTMLElement | undefined): void {
    if (first_item !== undefined && !element.classList.contains("popover-sheet")) {
        first_item.focus({preventScroll: true});
        return;
    }
    if (!element.hasAttribute("tabindex")) {
        element.tabIndex = -1;
    }
    element.focus({preventScroll: true});
}
