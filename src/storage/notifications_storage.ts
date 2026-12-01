// Keeps whether the user said never to ask for permission to show
// desktop notifications on this computer, as the Zulip web app's
// navbar_alerts does with its "dontAskForNotifications"
// localStorage key.

export const DONT_ASK_FOR_NOTIFICATIONS_STORAGE_KEY =
    "zulip_new_frontend.dont_ask_for_notifications";

export function load_dont_ask_for_notifications(): boolean {
    try {
        return localStorage.getItem(DONT_ASK_FOR_NOTIFICATIONS_STORAGE_KEY) === "true";
    } catch {
        // Storage can be blocked by the browser's privacy settings.
        return false;
    }
}

export function save_dont_ask_for_notifications(): void {
    try {
        localStorage.setItem(DONT_ASK_FOR_NOTIFICATIONS_STORAGE_KEY, "true");
    } catch {
        // When storage is blocked, the banner asks again after a
        // reload.
    }
}
