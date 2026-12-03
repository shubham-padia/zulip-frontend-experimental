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
const LAYER_SELECTOR = "dialog, [role='dialog'], [aria-modal='true'], [popover]";

export function focusable_elements(container: HTMLElement): HTMLElement[] {
    return [...container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter(
        (element) => element.tabIndex >= 0 && element.closest("[hidden], [inert]") === null,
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

// A modal <dialog> keeps the page behind it inert, but Tab can still
// leave it, for the browser's own controls, and Zulip's modals keep
// focus in. This keeps Tab in the open dialog that holds the focus,
// or else in the last one opened, for every dialog the app shows.
export function install_dialog_focus_trap(root: Document): () => void {
    const on_keydown = (event: KeyboardEvent): void => {
        if (event.key !== "Tab") {
            return;
        }
        const focused = root.activeElement?.closest<HTMLDialogElement>("dialog[open]");
        const dialog =
            focused ?? [...root.querySelectorAll<HTMLDialogElement>("dialog[open]")].at(-1);
        if (dialog !== undefined) {
            trap_tab(dialog, event);
        }
    };
    root.addEventListener("keydown", on_keydown);
    return () => {
        root.removeEventListener("keydown", on_keydown);
    };
}
