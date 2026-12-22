// Keeps whether the user said never to ask for permission to show
// desktop notifications on this computer, as the Zulip web app's
// navbar_alerts does with its "dontAskForNotifications"
// localStorage key.

import * as z from "zod/mini";

import {load_saved, save} from "./local_storage.ts";

export const DONT_ASK_FOR_NOTIFICATIONS_STORAGE_KEY =
    "zulip_new_frontend.dont_ask_for_notifications";

export function load_dont_ask_for_notifications(): boolean {
    return load_saved(DONT_ASK_FOR_NOTIFICATIONS_STORAGE_KEY, z.boolean()) ?? false;
}

// When storage is blocked, the banner asks again after a reload.
export function save_dont_ask_for_notifications(): void {
    save(DONT_ASK_FOR_NOTIFICATIONS_STORAGE_KEY, true);
}
