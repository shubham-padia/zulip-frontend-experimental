// Whether the location's hash opens the settings overlay, and how to
// close it. As the web app's browser_history.ts, closing returns to
// the hash the overlay opened over, so that the view behind it stays.
// As its settings_panel_menu.ts, a section with tabs opens again at
// the tab last shown.

import {type Accessor, createMemo, createSignal} from "solid-js";

import {create_location_hash} from "../routing/narrow_route.ts";

import {
    type SettingsRoute,
    type SettingsSection,
    type SettingsTab,
    first_section,
    parse_settings_hash,
    settings_hash,
} from "./settings_sections.ts";

export type SettingsRouteState = {
    route: Accessor<SettingsRoute | undefined>;
    // The hash of a section, at its last shown tab.
    section_hash: (section: SettingsSection) => string;
    // The hash of the section last shown of the personal or the
    // organization settings.
    tab_hash: (tab: SettingsTab) => string;
    // Whether the user asked for the organization's less used
    // sections, which stay listed when the settings open again.
    shows_minor_sections: Accessor<boolean>;
    set_shows_minor_sections: (show: boolean) => void;
    close: () => void;
};

// Must be called in a reactive owner, as create_location_hash.
export function create_settings_route(): SettingsRouteState {
    const hash = create_location_hash();
    // The last hash that was not a settings hash: the view behind
    // the overlay. Empty, for the home view, if the app opened at
    // a settings hash.
    let hash_before_overlay = "";
    // The section last shown of each tab, which a hash that names no
    // section opens again.
    const last_sections = new Map<SettingsTab, SettingsSection>();
    const route = createMemo(
        () => {
            const current = hash();
            const settings_route = parse_settings_hash(current);
            if (settings_route === undefined) {
                hash_before_overlay = current;
                return undefined;
            }
            const {tab, section, section_given} = settings_route;
            if (section_given) {
                last_sections.set(tab, section);
                return settings_route;
            }
            return {...settings_route, section: last_sections.get(tab) ?? section};
        },
        {
            equals: (a, b) =>
                a?.tab === b?.tab &&
                a?.section === b?.section &&
                a?.section_given === b?.section_given &&
                a?.section_tab === b?.section_tab,
        },
    );
    const [shows_minor_sections, set_shows_minor_sections] = createSignal(false);
    const last_section_tabs = createMemo((previous?: ReadonlyMap<SettingsSection, string>) => {
        const current = route();
        if (current?.section_tab === undefined) {
            return previous ?? new Map<SettingsSection, string>();
        }
        return new Map(previous).set(current.section, current.section_tab);
    });
    const section_hash = (section: SettingsSection): string =>
        settings_hash(section, last_section_tabs().get(section));
    return {
        route,
        section_hash,
        shows_minor_sections,
        set_shows_minor_sections,
        tab_hash(tab) {
            const current = route();
            return section_hash(
                current?.tab === tab
                    ? current.section
                    : (last_sections.get(tab) ?? first_section(tab)),
            );
        },
        close() {
            window.location.hash = hash_before_overlay;
        },
    };
}
