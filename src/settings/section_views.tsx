// The view of each settings section, keyed by "<tab>/<section key>",
// as in settings_sections.ts. A section without a view shows a
// placeholder.

import type {JSX} from "@solidjs/web";

import {AlertWordsSection} from "./sections/alert_words.tsx";
import {MutedUsersSection} from "./sections/muted_users.tsx";

export const settings_section_views: Record<string, (() => JSX.Element) | undefined> = {
    "settings/alert-words": AlertWordsSection,
    "settings/muted-users": MutedUsersSection,
};
