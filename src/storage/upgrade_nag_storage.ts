// Remembers when the user dismissed the server upgrade alert for a
// week, as the web app's "lastUpgradeNagDismissalTime" localStorage
// key.

import * as z from "zod/mini";

export const UPGRADE_NAG_STORAGE_KEY = "zulip_new_frontend.last_upgrade_nag_dismissal_time";

export function load_upgrade_nag_dismissal_time(): number | undefined {
    try {
        const parsed = z
            .number()
            .safeParse(JSON.parse(localStorage.getItem(UPGRADE_NAG_STORAGE_KEY) ?? "null"));
        return parsed.success ? parsed.data : undefined;
    } catch {
        // Storage can be blocked by the browser's privacy settings,
        // or hold something that is not JSON.
        return undefined;
    }
}

export function save_upgrade_nag_dismissal_time(time_ms: number): void {
    try {
        localStorage.setItem(UPGRADE_NAG_STORAGE_KEY, JSON.stringify(time_ms));
    } catch {
        // The alert then comes back with the next page load.
    }
}
