// Whether the last thing pressed was a key rather than the pointer, as
// a class of the page. The browser shows the focus ring also where the
// app itself moves the focus after a link or a reload.

const MODIFIER_KEYS = new Set(["Alt", "Control", "Meta", "Shift"]);

export function install_keyboard_used(page: Document): void {
    const root = page.documentElement;
    page.addEventListener(
        "keydown",
        (event) => {
            if (!MODIFIER_KEYS.has(event.key)) {
                root.classList.add("keyboard-used");
            }
        },
        {capture: true},
    );
    page.addEventListener(
        "pointerdown",
        () => {
            root.classList.remove("keyboard-used");
        },
        {capture: true},
    );
}
