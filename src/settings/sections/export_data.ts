// The data behind the organization's data exports, as zulip/zulip's
// web/src/settings_exports.ts and timerender.ts compute it
// (Apache-2.0).

import * as z from "zod/mini";

import {calendar_days_between} from "../../dates.ts";
import {$t, intl} from "../../i18n.ts";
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
            : Object.values(state.users)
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

// "Just now", "5 minutes ago", "Yesterday", "12 days ago" or a date,
// as the web app's timerender.relative_time_string_from_date.
export function relative_time(timestamp: number, now: Date): string {
    const date = new Date(timestamp * 1000);
    const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
    if (minutes <= 2) {
        return $t({defaultMessage: "Just now"});
    }
    if (minutes < 60) {
        return $t({defaultMessage: "{minutes} minutes ago"}, {minutes});
    }
    const hours = Math.floor(minutes / 60);
    if (hours < 24) {
        return hours === 1
            ? $t({defaultMessage: "An hour ago"})
            : $t({defaultMessage: "{hours} hours ago"}, {hours});
    }
    const days_old = calendar_days_between(date, now);
    if (days_old === 1) {
        return $t({defaultMessage: "Yesterday"});
    }
    if (days_old < 90) {
        return $t({defaultMessage: "{days_old} days ago"}, {days_old});
    }
    if (days_old < 365 && date.getFullYear() === now.getFullYear()) {
        return intl.formatDate(date, {month: "short", day: "numeric"});
    }
    return intl.formatDate(date, {year: "numeric", month: "short", day: "numeric"});
}
