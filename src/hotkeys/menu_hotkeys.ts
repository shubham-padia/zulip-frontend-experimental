// The page's shortcuts while a menu or a card is open. As in Zulip's
// hotkey.ts, such a menu takes only the keys that move in it and choose
// from it. Every other shortcut does what it always does, such as those
// that the menu shows beside its items, and here also closes the menu.

import {flush} from "solid-js";

import {shown_view_hash} from "../routing/beside_inbox.ts";
import {is_overlay_hash} from "../routing/narrow_route.ts";

import {is_escape_name} from "./hotkey_name.ts";

// Closes a menu after a shortcut, which may have opened another view.
type CloseAfterShortcut = (opened_view: boolean) => void;

// How to close each open menu that lets shortcuts through.
const open_menus = new Map<HTMLElement, CloseAfterShortcut>();

// Keys that a menu keeps, also when it has nothing to do for them.
const menu_keys = new Set([
    " ",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "ArrowUp",
    "End",
    "Enter",
    "Home",
    "J",
    "K",
    "Shift+Tab",
    "Tab",
]);

function asks_question(menu: HTMLElement): boolean {
    return menu.querySelector(".popover-confirm") !== null;
}

// For a menu that has opened. Returns a function that ends it.
export function let_hotkeys_through(menu: HTMLElement, close: CloseAfterShortcut): () => void {
    open_menus.set(menu, close);
    return () => {
        open_menus.delete(menu);
    };
}

// Whether the key is for the page, where these widgets are open. A
// question in a menu keeps all keys, as Zulip's confirmation dialogs.
export function goes_through_menus(key: string, open_widgets: Iterable<Element>): boolean {
    const widgets = [...open_widgets];
    return (
        widgets.length > 0 &&
        !menu_keys.has(key) &&
        !is_escape_name(key) &&
        widgets.every(
            (widget) =>
                widget instanceof HTMLElement && open_menus.has(widget) && !asks_question(widget),
        )
    );
}

// Runs a shortcut as if no menu had the focus, and then closes the
// menus that were open, unless it keeps them.
export function run_past_menus(run: () => boolean, keeps_menus: boolean): boolean {
    const menus = [...open_menus];
    const view_hash = shown_view_hash();
    const focused = document.activeElement;
    if (focused instanceof HTMLElement) {
        focused.blur();
    }
    if (!run()) {
        if (focused instanceof HTMLElement) {
            focused.focus({preventScroll: true});
        }
        return false;
    }
    flush();
    if (!keeps_menus) {
        const opened_view =
            shown_view_hash() !== view_hash && !is_overlay_hash(window.location.hash);
        for (const [menu, close] of menus) {
            // The shortcut may have closed it, opened another in its place,
            // or asked something in it.
            if (open_menus.get(menu) === close && !asks_question(menu)) {
                close(opened_view);
            }
        }
    }
    return true;
}
