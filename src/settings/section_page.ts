// The page that a settings section is on, for its lists and tables.

import {createContext} from "solid-js";

import type {SettingsIconName} from "./settings_sections.ts";

export type SectionPage = {title: string; icon: SettingsIconName};

// Null where a table or a card is not on a page of the settings, such as
// in a dialog.
export const SectionPageContext = createContext<SectionPage | null>(null);
