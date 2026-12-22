// Remembers which draft the compose box had open as a session ended,
// as the web app's reload.ts keeps compose_active_draft_id, for the
// next session of the same user in this tab. Signing in may take the
// tab to another page and back, which sessionStorage survives.

function storage_key(user_id: number): string {
    return `zulip_new_frontend.open_draft.${user_id}`;
}

export function save_open_draft_id(user_id: number, draft_id: string): void {
    try {
        sessionStorage.setItem(storage_key(user_id), draft_id);
    } catch {
        // When storage is blocked, the box stays closed.
    }
}

// The remembered draft, once.
export function take_open_draft_id(user_id: number): string | undefined {
    try {
        const draft_id = sessionStorage.getItem(storage_key(user_id));
        sessionStorage.removeItem(storage_key(user_id));
        return draft_id ?? undefined;
    } catch {
        return undefined;
    }
}
