// The view of each settings section, keyed by "<tab>/<section key>",
// as in settings_sections.ts. A section without a view shows a
// placeholder.

import type {JSX} from "@solidjs/web";

import {OrganizationPermissions} from "./sections/organization_permissions.tsx";
import {OrganizationProfile} from "./sections/organization_profile.tsx";
import {OrganizationSettings} from "./sections/organization_settings.tsx";

export const settings_section_views: Record<string, (() => JSX.Element) | undefined> = {
    "organization/organization-profile": OrganizationProfile,
    "organization/organization-settings": OrganizationSettings,
    "organization/organization-permissions": OrganizationPermissions,
};
