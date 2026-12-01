// Keeps keyboard focus inside a popover or modal until it closes, as
// Zulip's modals.ts and popover menus do.

const FOCUSABLE_SELECTOR = [
    "a[href]",
    "button:not(:disabled)",
    "input:not(:disabled)",
    "[tabindex]:not([tabindex='-1'])",
].join(", ");

// Tab and Shift+Tab cycle through what can take focus in the
// container, so that focus stays in it until it closes.
export function trap_tab(container: HTMLElement, event: KeyboardEvent): void {
    const focusable = [...container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)];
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
