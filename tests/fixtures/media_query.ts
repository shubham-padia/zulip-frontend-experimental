// jsdom has no matchMedia. This stands in for it, for queries of the
// form "(width >= 768px)" or "(width < 576px)", also joined with "and"
// in parentheses and "or", against a window width the test sets, the
// system's theme, which is light, and reduced motion, which is on so
// that tooltips hide at once. A test may also say that the screen is a
// touch screen.

import {vi} from "vitest";

// The app reads only the matches of a MediaQueryListEvent.
type Listener = (event: {matches: boolean}) => void;

let window_width = 1024;
let has_touch_screen = false;
const lists: {query: string; listeners: Set<Listener>}[] = [];

function matches(query: string): boolean {
    if (query === "(prefers-reduced-motion: reduce)") {
        return true;
    }
    if (query === "(prefers-color-scheme: dark)") {
        return false;
    }
    if (query === "(hover: none) and (pointer: coarse)") {
        return has_touch_screen;
    }
    if (query.includes(" or ")) {
        return query.split(" or ").some((part) => matches(part));
    }
    const joined = /^\((\(.+\)) and (\(.+\))\)$/.exec(query);
    if (joined !== null) {
        return matches(joined[1]!) && matches(joined[2]!);
    }
    const match = /^\(width (>=|<) ([\d.]+)px\)$/.exec(query);
    if (match === null) {
        throw new Error(`Unsupported media query: ${query}`);
    }
    const is_wide = window_width >= Number(match[2]);
    return match[1] === ">=" ? is_wide : !is_wide;
}

export function set_touch_screen(is_touch_screen: boolean): void {
    has_touch_screen = is_touch_screen;
}

export function stub_media_queries(width: number): void {
    window_width = width;
    has_touch_screen = false;
    lists.length = 0;
    vi.stubGlobal("matchMedia", (query: string) => {
        const list = {query, listeners: new Set<Listener>()};
        lists.push(list);
        return {
            get matches() {
                return matches(query);
            },
            media: query,
            addEventListener(_type: "change", listener: Listener) {
                list.listeners.add(listener);
            },
            removeEventListener(_type: "change", listener: Listener) {
                list.listeners.delete(listener);
            },
        };
    });
}

// Resizes the window, telling the queries whose result changed.
export function set_window_width(width: number): void {
    const before = new Map(lists.map((list) => [list, matches(list.query)]));
    window_width = width;
    for (const list of lists) {
        const now = matches(list.query);
        if (now !== before.get(list)) {
            for (const listener of list.listeners) {
                listener({matches: now});
            }
        }
    }
}
