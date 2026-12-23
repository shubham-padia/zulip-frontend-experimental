// The data behind the organization's data exports, as zulip/zulip's
// web/src/settings_exports.ts computes it (Apache-2.0).

import * as z from "zod/mini";

import {$t} from "../../i18n.ts";
import {plain_users} from "../../state/plain_state.ts";
import type {AppState} from "../../state/types.ts";
import {ROLE_ADMINISTRATOR, ROLE_OWNER} from "../../user_roles.ts";
import type {ExportConsent, ExportType, RealmExport} from "../api/organization.ts";
import {realm_export_schema} from "../api/organization.ts";
import type {SettingsData} from "../settings_data.ts";

// The web app's settings_config.email_address_visibility_values.nobody.
const EMAIL_VISIBILITY_NOBODY = 5;

export function export_type_description(type: ExportType): string {
    switch (type) {
        case "public":
            return $t({defaultMessage: "Public data"});
        case "full_with_consent":
            return $t({defaultMessage: "Public and private data (with consent)"});
        default:
            return $t({defaultMessage: "All public and private data"});
    }
}

// Before feature level 449, export types were numbers: 1 public, 2
// with consent and 3 without.
export function normalize_export_type(type: RealmExport["export_type"]): ExportType {
    switch (type) {
        case 2:
        case "full_with_consent":
            return "full_with_consent";
        case 3:
        case "full_without_consent":
            return "full_without_consent";
        default:
            return "public";
    }
}

// The types an administrator may start: an owner of an organization
// that allows it may export private data without consent.
export function export_type_options(data: SettingsData, is_owner: boolean): ExportType[] {
    const full_access = data["realm_owner_full_content_access"] === true;
    return ["public", is_owner && full_access ? "full_without_consent" : "full_with_consent"];
}

// The exports to show: from the last realm_export event, which
// carries them all, or else as fetched.
export function current_exports(
    data: SettingsData,
    fetched: readonly RealmExport[] | undefined,
): RealmExport[] | undefined {
    const from_event = z.array(realm_export_schema).safeParse(data["realm_exports"]);
    if (from_event.success) {
        return from_event.data;
    }
    return fetched === undefined ? undefined : [...fetched];
}

// The fetched consents with the changes since, for active humans.
// Those who joined since have not consented yet.
export function current_consents(
    state: AppState,
    fetched: readonly ExportConsent[],
): ExportConsent[] {
    const changes = z
        .record(z.string(), z.boolean())
        .safeParse(state.settings_data["export_consent_changes"]);
    const fetched_ids = new Set(fetched.map((consent) => consent.user_id));
    const joined =
        fetched.length === 0
            ? []
            : Object.values(plain_users(state))
                  .filter((user) => !fetched_ids.has(user.user_id))
                  .map((user) => ({user_id: user.user_id, consented: false}));
    return [...fetched, ...joined]
        .filter((consent) => {
            const user = state.users[consent.user_id];
            return user !== undefined && user.is_active && !user.is_bot;
        })
        .map((consent) => {
            const changed = changes.success ? changes.data[String(consent.user_id)] : undefined;
            return changed === undefined ? consent : {...consent, consented: changed};
        });
}

// Users whose accounts the export cannot make usable, since nobody may
// see their email: in a standard export those without consent, and in
// a public export everyone. Their administrators are listed apart.
export function unusable_users(
    state: AppState,
    consents: readonly ExportConsent[],
    type: ExportType,
): {user_ids: number[]; admin_ids: number[]} {
    if (type === "full_without_consent") {
        return {user_ids: [], admin_ids: []};
    }
    const user_ids = consents
        .filter(
            (consent) =>
                consent.email_address_visibility === EMAIL_VISIBILITY_NOBODY &&
                (type === "public" || !consent.consented),
        )
        .map((consent) => consent.user_id);
    const admin_ids = user_ids.filter((user_id) => {
        const role = state.users[user_id]?.role;
        return role === ROLE_OWNER || role === ROLE_ADMINISTRATOR;
    });
    return {user_ids, admin_ids};
}
