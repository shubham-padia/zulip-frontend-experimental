// @vitest-environment jsdom

import {afterEach, describe, expect, it, vi} from "vitest";

import type {ElectronBridge} from "../../src/desktop_app/electron_bridge.ts";
import type {DesktopNotifications} from "../../src/notifications/desktop_notifications.ts";
import {
    browser_notification_api,
    create_desktop_notifications,
} from "../../src/notifications/desktop_notifications.ts";
import {make_fake_notification_api} from "../fixtures/notifications.ts";

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

function show_options(
    key: string,
    message_id: number,
    on_click = vi.fn(),
): Parameters<DesktopNotifications["show"]>[0] {
    return {
        key,
        title: `title ${message_id}`,
        options: {body: `body ${message_id}`, tag: String(message_id)},
        message_id,
        message_count: 1,
        on_click,
    };
}

describe("browser_notification_api", () => {
    it("is undefined without the Notification API", () => {
        vi.stubGlobal("Notification", undefined);
        expect(browser_notification_api()).toBeUndefined();
    });

    it("wraps the browser's Notification", async () => {
        const created: [string, NotificationOptions][] = [];
        class StubNotification {
            static permission: NotificationPermission = "default";
            static requestPermission = vi.fn(async () => {
                await Promise.resolve();
                return "granted";
            });
            readonly title: string;
            constructor(title: string, options: NotificationOptions) {
                this.title = title;
                created.push([title, options]);
            }
        }
        vi.stubGlobal("Notification", StubNotification);
        const api = browser_notification_api();
        // The check without permission shows nothing.
        expect(created).toEqual([["", {}]]);
        expect(api?.permission()).toBe("default");
        await expect(api?.request_permission()).resolves.toBe("granted");
        api?.create("Hi", {body: "there"});
        expect(created.at(-1)).toEqual(["Hi", {body: "there"}]);
    });

    it("shows notifications through Zulip's desktop app", () => {
        const native = {close: vi.fn()};
        const new_notification = vi.fn<NonNullable<ElectronBridge["new_notification"]>>(
            () => native,
        );
        vi.stubGlobal("Notification", {permission: "granted"});
        vi.stubGlobal("electron_bridge", {new_notification});
        const notification = browser_notification_api()!.create("Hi", {body: "there"});
        const on_click = vi.fn();
        notification.addEventListener("click", on_click);
        expect(new_notification).toHaveBeenCalledWith("Hi", {body: "there"}, expect.anything());
        const dispatch = new_notification.mock.calls[0]![2];
        dispatch("click", {});
        expect(on_click).toHaveBeenCalledOnce();
        notification.close();
        expect(native.close).toHaveBeenCalledOnce();
    });

    it("is undefined where the constructor throws a TypeError", () => {
        vi.stubGlobal(
            "Notification",
            class {
                static permission = "default";
                readonly title = "";
                constructor() {
                    throw new TypeError("Illegal constructor");
                }
            },
        );
        expect(browser_notification_api()).toBeUndefined();
    });

    it("rethrows other errors", () => {
        vi.stubGlobal(
            "Notification",
            class {
                static permission = "default";
                readonly title = "";
                constructor() {
                    throw new RangeError("odd");
                }
            },
        );
        expect(() => browser_notification_api()).toThrow(RangeError);
    });

    it("skips the check once permission is granted", () => {
        const constructor = vi.fn();
        vi.stubGlobal(
            "Notification",
            class {
                static permission = "granted";
                readonly title = "";
                constructor() {
                    constructor();
                }
            },
        );
        expect(browser_notification_api()).toBeDefined();
        expect(constructor).not.toHaveBeenCalled();
    });
});

describe("create_desktop_notifications", () => {
    it("shows a notification and counts its messages", () => {
        const api = make_fake_notification_api();
        const on_change = vi.fn();
        const desktop = create_desktop_notifications(api, on_change);
        expect(desktop.is_supported()).toBe(true);
        desktop.show({...show_options("dm:8", 1), message_count: 2});
        expect(api.notifications).toMatchObject([
            {title: "title 1", options: {body: "body 1", tag: "1"}},
        ]);
        expect(desktop.message_count("dm:8")).toBe(2);
        expect(desktop.message_count("dm:12")).toBe(0);
        expect(desktop.message_ids()).toEqual([1]);
        expect(on_change).toHaveBeenCalledTimes(1);
    });

    it("replaces the notification with the same key", () => {
        const api = make_fake_notification_api();
        const desktop = create_desktop_notifications(api);
        desktop.show(show_options("dm:8", 1));
        desktop.show(show_options("dm:12", 2));
        desktop.show(show_options("dm:8", 3));
        expect(api.open().map((notification) => notification.title)).toEqual([
            "title 2",
            "title 3",
        ]);
        expect(desktop.message_ids().toSorted((a, b) => a - b)).toEqual([2, 3]);
    });

    it("forgets a notification the system closes, but not its replacement", () => {
        const api = make_fake_notification_api();
        const desktop = create_desktop_notifications(api);
        desktop.show(show_options("dm:8", 1));
        const [first] = api.notifications;
        desktop.show(show_options("dm:8", 2));
        // A late close event of the replaced notification.
        first!.fire_close();
        expect(desktop.message_ids()).toEqual([2]);
        api.notifications[1]!.fire_close();
        expect(desktop.message_ids()).toEqual([]);
        expect(desktop.message_count("dm:8")).toBe(0);
    });

    it("shows nothing without permission", () => {
        const api = make_fake_notification_api("default");
        const desktop = create_desktop_notifications(api);
        desktop.show(show_options("dm:8", 1));
        expect(api.notifications).toEqual([]);
        expect(desktop.message_ids()).toEqual([]);
    });

    it("shows nothing without the API", () => {
        const desktop = create_desktop_notifications(undefined);
        expect(desktop.is_supported()).toBe(false);
        desktop.show(show_options("dm:8", 1));
        expect(desktop.message_ids()).toEqual([]);
    });

    it("stops after the constructor throws a TypeError", () => {
        const api = make_fake_notification_api();
        const create = vi.spyOn(api, "create").mockImplementation(() => {
            throw new TypeError("Illegal constructor");
        });
        const desktop = create_desktop_notifications(api);
        desktop.show(show_options("dm:8", 1));
        expect(desktop.is_supported()).toBe(false);
        desktop.show(show_options("dm:8", 2));
        expect(create).toHaveBeenCalledTimes(1);
        create.mockImplementation(() => {
            throw new RangeError("odd");
        });
        expect(() => {
            create_desktop_notifications(api).show(show_options("dm:8", 3));
        }).toThrow(RangeError);
    });

    it("closes a clicked notification and focuses the window", () => {
        const api = make_fake_notification_api();
        const focus = vi.spyOn(window, "focus").mockImplementation(() => undefined);
        const on_click = vi.fn();
        const desktop = create_desktop_notifications(api);
        desktop.show(show_options("dm:8", 1, on_click));
        api.notifications[0]!.click();
        expect(on_click).toHaveBeenCalledTimes(1);
        expect(focus).toHaveBeenCalledTimes(1);
        expect(api.open()).toEqual([]);
        expect(desktop.message_ids()).toEqual([]);
    });

    it("closes the notifications of some messages, or all", () => {
        const api = make_fake_notification_api();
        const on_change = vi.fn();
        const desktop = create_desktop_notifications(api, on_change);
        desktop.show(show_options("dm:8", 1));
        desktop.show(show_options("dm:12", 2));
        desktop.show(show_options("channel:8:9:lunch", 3));
        desktop.close_messages((message_id) => message_id === 2);
        expect(api.open().map((notification) => notification.title)).toEqual([
            "title 1",
            "title 3",
        ]);
        desktop.close_all();
        expect(api.open()).toEqual([]);
        expect(desktop.message_ids()).toEqual([]);
        expect(on_change).toHaveBeenCalled();
        on_change.mockClear();
        desktop.close_all();
        expect(on_change).not.toHaveBeenCalled();
    });
});
