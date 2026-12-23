// The browser's Notification API, and the notifications shown, as in
// zulip/zulip's web/src/desktop_notifications.ts (Apache-2.0).

import type {ElectronBridge} from "../desktop_app/electron_bridge.ts";
import {get_electron_bridge} from "../desktop_app/electron_bridge.ts";

export type NotificationHandle = {
    close: () => void;
    addEventListener: (type: "click" | "close", listener: () => void) => void;
};

export type NotificationApi = {
    permission: () => NotificationPermission;
    request_permission: () => Promise<NotificationPermission>;
    // Throws a TypeError where the browser supports only persistent
    // notifications, which need a service worker.
    create: (title: string, options: NotificationOptions) => NotificationHandle;
};

// A notification Zulip's desktop app shows, which reports its events
// through a function rather than as an EventTarget.
function create_bridge_notification(
    new_notification: NonNullable<ElectronBridge["new_notification"]>,
    title: string,
    options: NotificationOptions,
): NotificationHandle {
    const events = new EventTarget();
    const notification = new_notification(title, options, (type, event_init) =>
        events.dispatchEvent(new Event(type, event_init)),
    );
    return {
        close() {
            notification.close();
        },
        addEventListener(type, listener) {
            events.addEventListener(type, listener);
        },
    };
}

// The browser's Notification API, or the desktop app's, or undefined
// where there is none.
export function browser_notification_api(): NotificationApi | undefined {
    if (typeof Notification === "undefined") {
        return undefined;
    }
    const api: NotificationApi = {
        permission: () => Notification.permission,
        request_permission: async () => Notification.requestPermission(),
        create: (title, options) => new Notification(title, options),
    };
    const new_notification = get_electron_bridge()?.new_notification;
    if (new_notification !== undefined) {
        return {
            ...api,
            create: (title, options) =>
                create_bridge_notification(new_notification, title, options),
        };
    }
    // Most mobile browsers have the Notification interface, but its
    // constructor throws a TypeError. A notification constructed
    // without permission is never shown, so this checks without
    // bothering the user. With permission, the first notification
    // checks.
    if (Notification.permission !== "granted") {
        try {
            api.create("", {});
        } catch (error) {
            if (error instanceof TypeError) {
                return undefined;
            }
            throw error;
        }
    }
    return api;
}

export type DesktopNotifications = {
    // Whether the browser can show notifications at all.
    is_supported: () => boolean;
    // How many messages the notification with this key counts, or 0
    // if none shows.
    message_count: (key: string) => number;
    // Shows a notification, replacing the one with the same key.
    show: (notification: {
        key: string;
        title: string;
        options: NotificationOptions;
        message_id: number;
        message_count: number;
        on_click: () => void;
    }) => void;
    // The messages whose notifications show.
    message_ids: () => number[];
    // Closes the notifications of messages that match.
    close_messages: (matches: (message_id: number) => boolean) => void;
    close_all: () => void;
};

// on_change runs when notifications show or close.
export function create_desktop_notifications(
    initial_api: NotificationApi | undefined,
    on_change: () => void = () => undefined,
): DesktopNotifications {
    let api = initial_api;
    const shown = new Map<
        string,
        {handle: NotificationHandle; message_id: number; message_count: number}
    >();

    function create(
        allowed_api: NotificationApi,
        title: string,
        options: NotificationOptions,
    ): NotificationHandle | undefined {
        try {
            return allowed_api.create(title, options);
        } catch (error) {
            if (!(error instanceof TypeError)) {
                throw error;
            }
            api = undefined;
            return undefined;
        }
    }

    return {
        is_supported: () => api !== undefined,
        message_count: (key) => shown.get(key)?.message_count ?? 0,
        message_ids: () =>
            shown
                .values()
                .map((entry) => entry.message_id)
                .toArray(),
        show(notification) {
            const {key} = notification;
            const replaced = shown.get(key);
            if (replaced !== undefined) {
                replaced.handle.close();
                shown.delete(key);
                on_change();
            }
            if (api?.permission() !== "granted") {
                return;
            }
            const handle = create(api, notification.title, notification.options);
            if (handle === undefined) {
                return;
            }
            shown.set(key, {
                handle,
                message_id: notification.message_id,
                message_count: notification.message_count,
            });
            on_change();
            handle.addEventListener("click", () => {
                handle.close();
                notification.on_click();
                window.focus();
            });
            handle.addEventListener("close", () => {
                // A replaced notification may close after its
                // replacement shows.
                if (shown.get(key)?.handle === handle) {
                    shown.delete(key);
                    on_change();
                }
            });
        },
        close_messages(matches) {
            for (const [key, entry] of shown) {
                if (matches(entry.message_id)) {
                    entry.handle.close();
                    shown.delete(key);
                    on_change();
                }
            }
        },
        close_all() {
            for (const entry of shown.values()) {
                entry.handle.close();
            }
            if (shown.size > 0) {
                shown.clear();
                on_change();
            }
        },
    };
}
