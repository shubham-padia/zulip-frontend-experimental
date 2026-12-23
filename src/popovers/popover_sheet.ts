// Popovers on narrow screens. As Zulip's popover_menus.ts shows its
// popovers as overlays below its md breakpoint, a popover there
// leaves its anchor and becomes a sheet along the bottom of the
// window, over a scrim. Every popover places itself through
// place_popover, so that they all share this behavior.

import "./popover.css";
import "./popover_sheet.css";

// Zulip's md breakpoint, below which the left sidebar is an overlay
// too.
const WIDE_SCREEN_QUERY = "(width >= 768px)";

// The inline styles a popover sets to sit by its anchor.
const ANCHORED_PROPERTIES = ["left", "top", "right", "bottom", "transform-origin"];

// The open popovers, by what places each by its anchor.
const open_popovers = new Map<HTMLElement, () => void>();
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

function update_scrim(): void {
    const has_sheet = open_popovers
        .keys()
        .some((element) => element.classList.contains("popover-sheet"));
    if (has_sheet && scrim === undefined) {
        scrim = document.createElement("div");
        scrim.className = "popover-sheet-scrim";
        document.body.append(scrim);
    } else if (!has_sheet && scrim !== undefined) {
        scrim.remove();
        scrim = undefined;
    }
}

// Content that loads late, such as the emoji, makes a popover taller
// than what its first place had room for. A question that takes the
// place of a menu makes it shorter, and its menu may have opened above
// the anchor.
const size_observers = new Map<HTMLElement, ResizeObserver>();

function follow_size(element: HTMLElement): void {
    // The unit tests' jsdom has none.
    if (typeof ResizeObserver === "undefined" || size_observers.has(element)) {
        return;
    }
    const observer = new ResizeObserver(() => {
        if (!is_sheet_mode()) {
            open_popovers.get(element)?.();
        }
    });
    observer.observe(element);
    size_observers.set(element, observer);
}

// Places an open popover: as a sheet on a narrow screen, else by its
// anchor, with place_anchored. Call it again whenever the popover
// should move, and end_popover once it closes.
export function place_popover(element: HTMLElement, place_anchored: () => void): void {
    open_popovers.set(element, place_anchored);
    follow_size(element);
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
    size_observers.get(element)?.disconnect();
    size_observers.delete(element);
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
