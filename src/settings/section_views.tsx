// The view of each settings section, keyed by "<tab>/<section key>",
// as in settings_sections.ts. A section without a view shows a
// placeholder.

import type {JSX} from "@solidjs/web";

import {AuthMethodsSection} from "./sections/auth_methods.tsx";
import {BotsSection} from "./sections/bots.tsx";
import {DataExportsSection} from "./sections/data_exports.tsx";
import {ProfileFieldsSection} from "./sections/profile_fields.tsx";
import {UsersSection} from "./sections/users.tsx";

export const settings_section_views: Record<string, (() => JSX.Element) | undefined> = {
    "organization/users": UsersSection,
    "organization/bot-list-admin": BotsSection,
    "organization/profile-field-settings": ProfileFieldsSection,
    "organization/auth-methods": AuthMethodsSection,
    "organization/data-exports-admin": DataExportsSection,
};
