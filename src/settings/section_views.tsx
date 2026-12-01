// The view of each settings section, keyed by "<tab>/<section key>",
// as in settings_sections.ts. A section without a view shows a
// placeholder.

import type {JSX} from "@solidjs/web";

import {UsersSection} from "./sections/users.tsx";

export const settings_section_views: Record<string, (() => JSX.Element) | undefined> = {
    "organization/users": UsersSection,
};
