// Which alert shows above the navbar, as zulip/zulip's
// web/src/navbar_alerts.ts (Apache-2.0) picks one: the first that
// applies, in the web app's order. The desktop notifications alert
// is NotificationsBanner, in the main column.

import * as z from "zod/mini";

import {DAY_MS} from "../dates.ts";
import {demo_days_remaining} from "../demo_organizations/demo_organization.ts";
import {read_setting} from "../settings/settings_data.ts";
import {is_organization_admin} from "../state/permissions.ts";
import type {AppState} from "../state/types.ts";

import type {ManyUnreads} from "./many_unreads.ts";
import {offered_time_zone} from "./time_zone_offer.ts";

// The server upgrade alert stays away this long after "Dismiss for
// a week".
const UPGRADE_NAG_DISMISSAL_MS = 7 * DAY_MS;

// How old an organization is before its administrators are asked to
// describe it.
const ORGANIZATION_PROFILE_DEADLINE_MS = 15 * DAY_MS;

export type NavbarAlert =
    | {kind: "demo_organization_deadline"; days_remaining: number}
    | {kind: "desktop_app_insecure"}
    | {kind: "browser_unsupported"}
    | {kind: "time_zone_offer"; time_zone: string}
    | {kind: "server_needs_upgrade"}
    | {kind: "outgoing_mail_unconfigured"}
    | {kind: "many_unreads"; many_unreads: ManyUnreads}
    | {kind: "organization_profile_incomplete"}
    | {kind: "profile_missing_required_fields"}
    | {kind: "most_messages_muted"; percent_muted: number};

function is_organization_profile_incomplete(state: AppState, now_ms: number): boolean {
    const date_created = read_setting(state.settings_data, "realm_date_created", z.number());
    const description = read_setting(state.settings_data, "realm_description", z.string());
    return (
        is_organization_admin(state) &&
        date_created !== undefined &&
        now_ms - date_created * 1000 >= ORGANIZATION_PROFILE_DEADLINE_MS &&
        description !== undefined &&
        // An import describes the organization this way.
        (description === "" || /^Organization imported from [A-Za-z]+[!.]$/.test(description))
    );
}

function is_missing_required_fields(state: AppState): boolean {
    const values = state.users[state.current_user_id]?.profile_data;
    return state.custom_profile_fields.some(
        (field) => field.required && (values?.[field.id]?.value ?? "") === "",
    );
}

// What the state does not tell.
export type AlertFacts = {
    // When the user last dismissed the server upgrade alert for a
    // week, in milliseconds since the epoch.
    upgrade_nag_dismissed_at?: number | undefined;
    is_desktop_app_insecure?: boolean;
    is_browser_unsupported_old_version?: boolean;
    many_unreads?: ManyUnreads | undefined;
    // The percentage of the loaded messages that are muted, if it is
    // worth a warning.
    percent_muted?: number | undefined;
};

export function navbar_alert(
    state: AppState,
    now_ms: number,
    facts: AlertFacts = {},
): NavbarAlert | undefined {
    const days_remaining = demo_days_remaining(state, now_ms);
    if (days_remaining !== undefined) {
        return {kind: "demo_organization_deadline", days_remaining};
    }
    if (facts.is_desktop_app_insecure === true) {
        return {kind: "desktop_app_insecure"};
    }
    if (facts.is_browser_unsupported_old_version === true) {
        return {kind: "browser_unsupported"};
    }
    const time_zone = offered_time_zone(state, now_ms);
    if (time_zone !== undefined) {
        return {kind: "time_zone_offer", time_zone};
    }
    if (
        state.realm.server_needs_upgrade &&
        (facts.upgrade_nag_dismissed_at === undefined ||
            now_ms > facts.upgrade_nag_dismissed_at + UPGRADE_NAG_DISMISSAL_MS)
    ) {
        return {kind: "server_needs_upgrade"};
    }
    if (state.page_params.warn_no_email && is_organization_admin(state)) {
        return {kind: "outgoing_mail_unconfigured"};
    }
    if (facts.many_unreads !== undefined) {
        return {kind: "many_unreads", many_unreads: facts.many_unreads};
    }
    if (is_organization_profile_incomplete(state, now_ms)) {
        return {kind: "organization_profile_incomplete"};
    }
    if (is_missing_required_fields(state)) {
        return {kind: "profile_missing_required_fields"};
    }
    if (facts.percent_muted !== undefined) {
        return {kind: "most_messages_muted", percent_muted: facts.percent_muted};
    }
    return undefined;
}
