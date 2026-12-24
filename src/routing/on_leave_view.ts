import {createEffect, onSettled} from "solid-js";

const stay_open_callbacks = new Set<() => void>();

// Calls back when the user goes elsewhere, such as with the browser's
// back button, until the function it returns is called.
export function watch_leaving_view(leave: () => void): () => void {
    // The event of a change from just before the call may still come.
    let view_hash = window.location.hash;
    const stay_open = (): void => {
        view_hash = window.location.hash;
    };
    const on_hashchange = (): void => {
        if (window.location.hash !== view_hash) {
            leave();
        }
    };
    stay_open_callbacks.add(stay_open);
    window.addEventListener("hashchange", on_hashchange);
    return () => {
        stay_open_callbacks.delete(stay_open);
        window.removeEventListener("hashchange", on_hashchange);
    };
}

// For a component that closes when the user goes elsewhere.
export function on_leave_view(leave: () => void): void {
    onSettled(() => watch_leaving_view(leave));
}

// For a component that stays while what it opens is closed.
export function on_leave_view_while(is_open: () => boolean, leave: () => void): void {
    createEffect(is_open, (open) => (open ? watch_leaving_view(leave) : undefined));
}

// Call it right after changing the URL when the user did not go
// elsewhere, such as when their view got another name.
export function stay_in_view(): void {
    for (const stay_open of stay_open_callbacks) {
        stay_open();
    }
}
