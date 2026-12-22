// Which tab of the help overlay is open. Apart from the overlay
// itself, so that what opens it does not load its code.

import type {Accessor} from "solid-js";
import {createSignal} from "solid-js";

import type {AppState} from "../state/types.ts";

export type InfoTab = "keyboard-shortcuts" | "message-formatting" | "search-filters";

export type InfoOverlay = {
    // The tab shown, or undefined while the overlay is closed.
    tab: Accessor<InfoTab | undefined>;
    open: (tab: InfoTab) => void;
    close: () => void;
};

const overlays_by_state = new WeakMap<AppState, InfoOverlay>();

// Which tab of the overlay is open, shared by the session's
// components, such as the help menu and the ? key.
export function info_overlay(state: AppState): InfoOverlay {
    let overlay = overlays_by_state.get(state);
    if (overlay === undefined) {
        const [tab, set_tab] = createSignal<InfoTab | undefined>(undefined);
        overlay = {
            tab,
            open(tab) {
                set_tab(tab);
            },
            close() {
                set_tab(undefined);
            },
        };
        overlays_by_state.set(state, overlay);
    }
    return overlay;
}
