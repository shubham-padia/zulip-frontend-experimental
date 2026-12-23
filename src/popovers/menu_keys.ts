// The keys that move between the items of a menu, as Zulip's
// popover_items_handle_keyboard.

import {has_mac_keyboard} from "../compose/compose_textarea.ts";
import {hotkey_name} from "../hotkeys/hotkey_name.ts";

// The key that moves the menu focus for a key press: the arrow
// keys, Home and End, and as in Zulip, J and K for down and up.
export function menu_focus_key(event: KeyboardEvent): string {
    switch (hotkey_name(event, has_mac_keyboard())) {
        case "J":
            return "ArrowDown";
        case "K":
            return "ArrowUp";
    }
    return event.key;
}

// Moves focus between the items for the arrow, Home and End keys,
// wrapping around. Returns whether it handled the key. As in
// Zulip, an item whose focus the user has not seen, such as the
// first item of a menu opened with the mouse, counts as no item, so
// that the first arrow key press shows the first or last item rather
// than skip one.
export function move_menu_focus(items: HTMLElement[], key: string, focus_unseen = false): boolean {
    if (items.length === 0) {
        return false;
    }
    const index = focus_unseen ? -1 : items.findIndex((item) => item === document.activeElement);
    let next: number;
    switch (key) {
        case "ArrowDown":
            next = index + 1;
            break;
        case "ArrowUp":
            next = index <= 0 ? items.length - 1 : index - 1;
            break;
        case "Home":
            next = 0;
            break;
        case "End":
            next = items.length - 1;
            break;
        default:
            return false;
    }
    items[next % items.length]!.focus();
    return true;
}
