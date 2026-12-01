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
// container, so that focus stays in it until it closes.
export function trap_tab(container: HTMLElement, event: KeyboardEvent): void {
    if (event.defaultPrevented || in_nested_layer(container, event.target)) {
        return;
    }
    const focusable = focusable_elements(container);
    const first = focusable[0];
    const last = focusable.at(-1);
    event.preventDefault();
    if (first === undefined || last === undefined) {
        return;
    }
    const index = focusable.findIndex((element) => element === document.activeElement);
    if (event.shiftKey) {
        (index <= 0 ? last : focusable[index - 1]!).focus();
    } else {
        (index === -1 || index === focusable.length - 1 ? first : focusable[index + 1]!).focus();
    }
}
