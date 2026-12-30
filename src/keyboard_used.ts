// Whether the last thing pressed was a key or the pointer, as a class
// of the page, which has neither before the first press. The browser
// shows the focus ring also where the app itself moves the focus after a
// link or a reload, and Safari may show it after a press of the pointer.

let last_key: string | undefined;

// The keys that move the focus from one control to the next, such as J
// and K in menus, or that give it back.
const FOCUS_KEYS = new Set([
    "Tab",
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "Home",
    "End",
    "j",
    "k",
    "Escape",
]);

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

// Where the pointer had the focus before, Safari does not mark the focus
// that the app moves for a key, such as in a menu that the pointer
// opened. From version 18.4 on, it can be told to.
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

// Whether the user has just moved the focus with a key, rather than the
// app, as when something opens.
export function was_focus_moved_by_key(): boolean {
    return is_keyboard_used() && last_key !== undefined && FOCUS_KEYS.has(last_key);
}

// Whether an element shows its focus, as it does after a key press,
// but not after a press of the mouse. For focus that the app moved, the
// browser's own answer is not always right in Safari.
export function shows_focus(element: Element): boolean {
    return is_keyboard_used() || (!was_pointer_used() && element.matches(":focus-visible"));
}
