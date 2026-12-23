// Starts a message from the left sidebar, in the view beside it.

import {createContext, flush, useContext} from "solid-js";

import type {ComposeStartOptions} from "../compose/compose_state.ts";
import {compose_controller} from "../compose/compose_state.ts";
import type {Narrow} from "../narrow_url.ts";
import type {AppState} from "../state/types.ts";

// Closes the sidebar where it covers the view, such as on a phone.
export const CloseSidebarContext = createContext<() => void>(() => {
    // The sidebar is beside the view.
});

// To call before start_message, as the compose box must be on screen
// to take the focus.
export function use_close_sidebar(): () => void {
    const close_sidebar = useContext(CloseSidebarContext);
    return () => {
        close_sidebar();
        flush();
    };
}

export function start_message(
    state: AppState,
    options: ComposeStartOptions,
    place: {
        // Undefined in a view such as Inbox.
        narrow: Narrow | undefined;
        // Where to compose from a view without a compose box.
        fallback_hash: string;
    },
): void {
    const request = {kind: "start", options} as const;
    const controller = compose_controller(state);
    // A view with a compose box, such as Inbox, composes in place. A
    // view without one, such as Scheduled messages, does not.
    if (controller.request(request)) {
        return;
    }
    if (place.narrow === undefined) {
        window.location.hash = place.fallback_hash;
    }
    controller.request_when_shown(request);
}
