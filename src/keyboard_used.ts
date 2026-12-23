// Whether the last thing pressed was a key or the pointer, as a class
// of the page, which has neither before the first press. The browser shows the focus ring also where the
// app itself moves the focus after a link or a reload.

const MODIFIER_KEYS = new Set(["Alt", "Control", "Meta", "Shift"]);

export function install_keyboard_used(page: Document): void {
    const root = page.documentElement;
    page.addEventListener(
        "keydown",
        (event) => {
            if (!MODIFIER_KEYS.has(event.key)) {
                root.classList.add("keyboard-used");
                root.classList.remove("pointer-used");
            }
        },
        {capture: true},
    );
    page.addEventListener(
        "pointerdown",
        () => {
            root.classList.remove("keyboard-used");
            root.classList.add("pointer-used");
        },
        {capture: true},
    );
}

// Whether focus that the browser marks as visible comes from the app,
// such as that of a menu's first item, after a press of the pointer.
export function was_pointer_used(): boolean {
    return document.documentElement.classList.contains("pointer-used");
}

// Whether the last press was of a key.
export function is_keyboard_used(): boolean {
    return document.documentElement.classList.contains("keyboard-used");
}
