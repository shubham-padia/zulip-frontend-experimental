// Remembers when the user dismissed the alert about many muted
// messages, as the web app's
// "majority_muted_messages_banner_dismissal_date" localStorage key.

import * as z from "zod/mini";

import {load_saved, save} from "./local_storage.ts";

export const MUTED_MESSAGES_ALERT_STORAGE_KEY =
    "zulip_new_frontend.muted_messages_alert_dismissal_time";

export function load_muted_messages_alert_dismissal_time(): number | undefined {
    return load_saved(MUTED_MESSAGES_ALERT_STORAGE_KEY, z.number());
}

export function save_muted_messages_alert_dismissal_time(time_ms: number): void {
    save(MUTED_MESSAGES_ALERT_STORAGE_KEY, time_ms);
}
