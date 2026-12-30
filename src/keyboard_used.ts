// Whether the last thing pressed was a key or the pointer, as a class
// of the page, which has neither before the first press. The browser
// shows the focus ring also where the app itself moves the focus after a
// link or a reload, and in Safari after a press of the pointer.

let last_key: string | undefined;

const MODIFIER_KEYS = new Set(["Alt", "Control", "Meta", "Shift"]);

export function install_keyboard_used(page: Document): void {
    const root = page.documentElement;
    // What had the focus as the window lost it, until the next focus.
    let left_at: Element | null | undefined;
    page.addEventListener(
        "keydown",
        (event) => {
            if (!MODIFIER_KEYS.has(event.key)) {
                last_key = event.key;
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
            left_at = undefined;
        },
        {capture: true},
    );

    // The page is not told of a key pressed in the browser's own bars,
    // such as Tab in the address bar, which moves the focus into the page
    // to another place than the one that had it.
    window.addEventListener("blur", () => {
        left_at = page.activeElement;
    });
    page.addEventListener("focusin", (event) => {
        if (left_at !== undefined && event.target !== left_at) {
            root.classList.remove("pointer-used");
        }
        left_at = undefined;
    });
    show_moved_focus();
}

// Safari marks no focus that the app moves after a press of the
// pointer, even if a key made the app move it, such as in a menu that
// the pointer opened. From version 18.4 on, it can be told to.
function show_moved_focus(): void {
    const {prototype} = HTMLElement;
    // eslint-disable-next-line @typescript-eslint/unbound-method -- Called on the element.
    prototype.focus = new Proxy(prototype.focus, {
        apply(focus, element: HTMLElement, [options]: [FocusOptions?]): void {
            Reflect.apply(focus, element, [
                is_keyboard_used() ? {focusVisible: true, ...options} : options,
            ]);
        },
    });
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

// Whether the last key pressed was Tab, with which the user moves the
// focus, and opens nothing.
export function was_tab_pressed(): boolean {
    return last_key === "Tab";
}

// Whether an element shows its focus, as it does after a key press,
// but not after a press of the mouse. An older Safari does not know it
// for focus that the app moved.
export function shows_focus(element: Element): boolean {
    return is_keyboard_used() || element.matches(":focus-visible");
}
