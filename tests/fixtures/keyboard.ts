// The page as after a press of a key, such as Tab, for what only shows
// for focus that the keyboard moves. A press of the pointer ends it.
export function mark_keyboard_used(): void {
    document.documentElement.classList.add("keyboard-used");
}
