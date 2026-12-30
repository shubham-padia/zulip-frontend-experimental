// Keeps keyboard focus inside a popover or modal until it closes, as
// Zulip's modals.ts and popover menus do.

const FOCUSABLE_SELECTOR = [
    "a[href]",
    "button:not(:disabled)",
    "input:not(:disabled)",
    "select:not(:disabled)",
    "textarea:not(:disabled)",
    "[tabindex]",
].join(", ");

// What opens over the container, such as a confirmation dialog in
// the settings overlay, keeps focus itself.
// Toasts are popovers only to show over it, and their buttons are among
// the container's.
export const LAYER_SELECTOR =
    "dialog, [role='dialog'], [aria-modal='true'], [popover]:not(.toast-stack)";

// As the browser's own Tab order, a group of radio buttons is one
// stop: its checked button, or its first one while none is checked.
// The arrow keys move within the group.
function is_radio_group_stop(element: HTMLElement, container: HTMLElement): boolean {
    if (!(element instanceof HTMLInputElement) || element.type !== "radio" || element.name === "") {
        return true;
    }
    const group = [...container.querySelectorAll<HTMLInputElement>('input[type="radio"]')].filter(
        (radio) => radio.name === element.name && radio.form === element.form,
    );
    const checked = group.find((radio) => radio.checked);
    return element === (checked ?? group[0]);
}

export function focusable_elements(container: HTMLElement): HTMLElement[] {
    return [...container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter(
        (element) =>
            element.tabIndex >= 0 &&
            element.closest("[hidden], [inert]") === null &&
            is_radio_group_stop(element, container),
    );
}

function in_nested_layer(container: HTMLElement, target: EventTarget | null): boolean {
    const layer = target instanceof Element ? target.closest(LAYER_SELECTOR) : null;
    return layer !== null && layer !== container && container.contains(layer);
}

// Tab and Shift+Tab cycle through what can take focus in the
// container, so that focus stays in it until it closes. A control
// that is not rendered, such as the filter in a closed dropdown's
// popover, refuses focus, so Tab moves on past it.
export function trap_tab(container: HTMLElement, event: KeyboardEvent): void {
    if (event.defaultPrevented || in_nested_layer(container, event.target)) {
        return;
    }
    const focusable = focusable_elements(container);
    event.preventDefault();
    const count = focusable.length;
    const step = event.shiftKey ? -1 : 1;
    let index = focusable.findIndex((element) => element === document.activeElement);
    if (index === -1) {
        index = event.shiftKey ? count : -1;
    }
    for (let tried = 0; tried < count; tried += 1) {
        index = (index + step + count) % count;
        const candidate = focusable[index]!;
        candidate.focus();
        if (document.activeElement === candidate) {
            return;
        }
    }
}

// Tab at the container's last control, and Shift+Tab at its first,
// stay where they are; Tab moves as usual in between.
export function stop_tab_at_ends(container: HTMLElement, event: KeyboardEvent): void {
    if (event.defaultPrevented || in_nested_layer(container, event.target)) {
        return;
    }
    const visible = focusable_elements(container).filter(
        (element) =>
            element.getClientRects().length > 0 &&
            window.getComputedStyle(element).visibility !== "hidden",
    );
    if (document.activeElement === visible.at(event.shiftKey ? 0 : -1)) {
        event.preventDefault();
    }
}

// The dialog that holds the focus, or else the last one, of those that
// are open.
export function open_dialog(root: Document): HTMLDialogElement | undefined {
    return (
        root.activeElement?.closest<HTMLDialogElement>("dialog[open]") ??
        [...root.querySelectorAll<HTMLDialogElement>("dialog[open]")].at(-1)
    );
}

// A modal <dialog> keeps the page behind it inert, but Tab can still
// leave it, for the browser's own controls, and Zulip's modals keep
// focus in. This keeps Tab in the open dialog that holds the focus,
// or else in the last one opened, for every dialog the app shows.
// The page's own overlay, the settings, is no <dialog>, so what shows
// over it, such as a menu or a toast, can hold the focus and keeps it.
// Focus that is nowhere, as after a focused control has gone, comes
// back into the overlay.
export function install_dialog_focus_trap(root: Document): () => void {
    const on_keydown = (event: KeyboardEvent): void => {
        if (event.key !== "Tab") {
            return;
        }
        const dialog = open_dialog(root);
        if (dialog !== undefined) {
            trap_tab(dialog, event);
            return;
        }
        const overlay = root.querySelector<HTMLElement>("[role='dialog'][aria-modal='true']");
        const {activeElement} = root;
        if (
            overlay !== null &&
            (activeElement === root.body ||
                activeElement === null ||
                overlay.contains(activeElement))
        ) {
            trap_tab(overlay, event);
        }
    };
    root.addEventListener("keydown", on_keydown);
    return () => {
        root.removeEventListener("keydown", on_keydown);
    };
}
