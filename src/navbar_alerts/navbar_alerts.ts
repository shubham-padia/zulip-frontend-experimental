// Which alert shows above the navbar, as zulip/zulip's
// web/src/navbar_alerts.ts (Apache-2.0) picks one: the first that
// applies, in the web app's order. The desktop notifications alert
// is NotificationsBanner, in the main column. Alerts this client
// cannot offer yet, such as for the user's profile, are left out.

import type {AppState} from "../state/types.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
// The server upgrade alert stays away this long after "Dismiss for
// a week".
const UPGRADE_NAG_DISMISSAL_MS = 7 * DAY_MS;

export type NavbarAlert =
    {kind: "demo_organization_deadline"; days_remaining: number} | {kind: "server_needs_upgrade"};

export function navbar_alert(
    state: Pick<AppState, "realm">,
    now_ms: number,
    // When the user last dismissed the server upgrade alert for a
    // week, in milliseconds since the epoch.
    upgrade_nag_dismissed_at: number | undefined,
): NavbarAlert | undefined {
    const deletion_date = state.realm.demo_organization_scheduled_deletion_date;
    if (deletion_date !== undefined) {
        return {
            kind: "demo_organization_deadline",
            days_remaining: Math.round(Math.abs(deletion_date * 1000 - now_ms) / DAY_MS),
        };
    }
    if (
        state.realm.server_needs_upgrade &&
        (upgrade_nag_dismissed_at === undefined ||
            now_ms > upgrade_nag_dismissed_at + UPGRADE_NAG_DISMISSAL_MS)
    ) {
        return {kind: "server_needs_upgrade"};
    }
    return undefined;
}
