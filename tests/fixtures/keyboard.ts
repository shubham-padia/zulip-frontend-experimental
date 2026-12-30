import {install_keyboard_used} from "../../src/keyboard_used.ts";

// The page as after a press of a key, such as Tab, for what only shows
// for focus that the keyboard moves. A press of the pointer ends it.
export function mark_keyboard_used(): void {
    document.documentElement.classList.add("keyboard-used");
}

let is_installed = false;

// A press of Tab that the app has seen, as when the user moves the focus.
export function press_tab(): void {
    if (!is_installed) {
        is_installed = true;
        install_keyboard_used(document);
    }
    document.dispatchEvent(new KeyboardEvent("keydown", {key: "Tab"}));
}
