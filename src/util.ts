// Small helpers shared across the client, as in zulip/zulip's
// web/src/util.ts (Apache-2.0).

// Whether two lists hold the same ids in the same order.
export function same_ids(a: readonly number[], b: readonly number[]): boolean {
    return a.length === b.length && a.every((id, index) => id === b[index]);
}

// Whether a key press goes to a text field, where letters are text
// rather than keyboard shortcuts.
export function is_typing_target(target: EventTarget | null): boolean {
    return (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
            target instanceof HTMLTextAreaElement ||
            (target instanceof HTMLInputElement &&
                !["button", "checkbox", "radio", "reset", "submit"].includes(target.type)) ||
            target instanceof HTMLSelectElement)
    );
}
