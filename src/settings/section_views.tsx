// The view of each settings section, keyed by "<tab>/<section key>",
// as in settings_sections.ts. A section without a view shows a
// placeholder.

import type {JSX} from "@solidjs/web";

import {NotificationsSection} from "./sections/notifications.tsx";
import {OrganizationLevelUserDefaultsSection} from "./sections/organization_level_user_defaults.tsx";
import {PreferencesSection} from "./sections/preferences.tsx";

export const settings_section_views: Record<string, (() => JSX.Element) | undefined> = {
    "settings/preferences": PreferencesSection,
    "settings/notifications": NotificationsSection,
    "organization/organization-level-user-defaults": OrganizationLevelUserDefaultsSection,
};
