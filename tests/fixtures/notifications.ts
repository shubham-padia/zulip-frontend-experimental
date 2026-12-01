// A fake of the browser's Notification API that records the
// notifications created.

import type {
    NotificationApi,
    NotificationHandle,
} from "../../src/notifications/desktop_notifications.ts";

export type FakeNotification = NotificationHandle & {
    title: string;
    options: NotificationOptions;
    closed: boolean;
    // Fires the browser's events, as when the user clicks it or the
    // system closes it.
    click: () => void;
    fire_close: () => void;
};

export type FakeNotificationApi = NotificationApi & {
    notifications: FakeNotification[];
    // The notifications not closed.
    open: () => FakeNotification[];
    request_permission_result: NotificationPermission;
};

export function make_fake_notification_api(
    permission: NotificationPermission = "granted",
): FakeNotificationApi {
    let current_permission = permission;
    const notifications: FakeNotification[] = [];
    const api: FakeNotificationApi = {
        notifications,
        open: () => notifications.filter((notification) => !notification.closed),
        request_permission_result: "granted",
        permission: () => current_permission,
        async request_permission() {
            // The browser asks the user first.
            await Promise.resolve();
            current_permission = api.request_permission_result;
            return current_permission;
        },
        create(title, options) {
            const listeners = {click: new Set<() => void>(), close: new Set<() => void>()};
            const notification: FakeNotification = {
                title,
                options,
                closed: false,
                close() {
                    if (!notification.closed) {
                        notification.closed = true;
                        notification.fire_close();
                    }
                },
                addEventListener(type, listener) {
                    listeners[type].add(listener);
                },
                click() {
                    for (const listener of listeners.click) {
                        listener();
                    }
                },
                fire_close() {
                    notification.closed = true;
                    for (const listener of listeners.close) {
                        listener();
                    }
                },
            };
            notifications.push(notification);
            return notification;
        },
    };
    return api;
}
