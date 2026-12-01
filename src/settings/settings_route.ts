// Whether the location's hash opens the settings overlay, and how to
// close it. As the web app's browser_history.ts, closing returns to
// the hash the overlay opened over, so that the view behind it stays.

import {type Accessor, createMemo} from "solid-js";

import {create_location_hash} from "../routing/narrow_route.ts";

import {type SettingsRoute, parse_settings_hash} from "./settings_sections.ts";

export type SettingsRouteState = {
    route: Accessor<SettingsRoute | undefined>;
    close: () => void;
};

// Must be called in a reactive owner, as create_location_hash.
export function create_settings_route(): SettingsRouteState {
    const hash = create_location_hash();
    // The last hash that was not a settings hash: the view behind
    // the overlay. Empty, for the default view, if the app opened at
    // a settings hash.
    let hash_before_overlay = "";
    const route = createMemo(
        () => {
            const current = hash();
            const settings_route = parse_settings_hash(current);
            if (settings_route === undefined) {
                hash_before_overlay = current;
            }
            return settings_route;
        },
        {
            equals: (a, b) =>
                a?.tab === b?.tab &&
                a?.section === b?.section &&
                a?.section_given === b?.section_given,
        },
    );
    return {
        route,
        close() {
            window.location.hash = hash_before_overlay === "" ? "#feed" : hash_before_overlay;
        },
    };
}
