// The state of the browser's current history entry, which several
// parts of the app keep their own fields in, to restore them when the
// user goes back or forward to the entry, or reloads the page.

// Keeps whatever else the entry's state holds.
export function update_history_entry(fields: Record<string, unknown>): void {
    const state: unknown = window.history.state;
    window.history.replaceState({...(state instanceof Object && state), ...fields}, "");
}
