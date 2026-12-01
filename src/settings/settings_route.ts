// Whether the location's hash opens the settings overlay, and how to
// close it. As the web app's browser_history.ts, closing returns to
// the hash the overlay opened over, so that the view behind it stays.
// As its settings_panel_menu.ts, a section with tabs opens again at
// the tab last shown.

import {type Accessor, createMemo} from "solid-js";

import {create_location_hash} from "../routing/narrow_route.ts";

import {
    type SettingsRoute,
    type SettingsSection,
    parse_settings_hash,
    settings_hash,
} from "./settings_sections.ts";

export type SettingsRouteState = {
    route: Accessor<SettingsRoute | undefined>;
    // The hash of a section, at its last shown tab.
    section_hash: (section: SettingsSection) => string;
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
                a?.section_given === b?.section_given &&
                a?.section_tab === b?.section_tab,
        },
    );
    const last_section_tabs = createMemo((previous?: ReadonlyMap<SettingsSection, string>) => {
        const current = route();
        if (current?.section_tab === undefined) {
            return previous ?? new Map<SettingsSection, string>();
        }
        return new Map(previous).set(current.section, current.section_tab);
    });
    return {
        route,
        section_hash: (section) => settings_hash(section, last_section_tabs().get(section)),
        close() {
            window.location.hash = hash_before_overlay === "" ? "#feed" : hash_before_overlay;
        },
    };
}
