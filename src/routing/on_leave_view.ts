import {onSettled} from "solid-js";

// For what closes when the user goes elsewhere, such as with the
// browser's back button. Must be called in a component.
export function on_leave_view(leave: () => void): void {
    onSettled(() => {
        // The event of a change from just before it opened may still
        // come.
        const opened_at = window.location.hash;
        const on_hashchange = (): void => {
            if (window.location.hash !== opened_at) {
                leave();
            }
        };
        window.addEventListener("hashchange", on_hashchange);
        return () => {
            window.removeEventListener("hashchange", on_hashchange);
        };
    });
}
