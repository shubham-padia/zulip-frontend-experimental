// Remembers when the user dismissed the server upgrade alert for a
// week, as the web app's "lastUpgradeNagDismissalTime" localStorage
// key.

import * as z from "zod/mini";

import {load_saved, save} from "./local_storage.ts";

export const UPGRADE_NAG_STORAGE_KEY = "zulip_new_frontend.last_upgrade_nag_dismissal_time";

export function load_upgrade_nag_dismissal_time(): number | undefined {
    return load_saved(UPGRADE_NAG_STORAGE_KEY, z.number());
}

// When storage is blocked, the alert comes back with the next page
// load.
export function save_upgrade_nag_dismissal_time(time_ms: number): void {
    save(UPGRADE_NAG_STORAGE_KEY, time_ms);
}
