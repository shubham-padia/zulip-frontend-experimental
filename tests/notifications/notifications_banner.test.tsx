import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {NotificationsBanner} from "../../src/notifications/notifications_banner.tsx";
import {load_dont_ask_for_notifications} from "../../src/storage/notifications_storage.ts";
import {type FakeNotificationApi, make_fake_notification_api} from "../fixtures/notifications.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    localStorage.clear();
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

function render_banner(api: FakeNotificationApi | undefined): HTMLElement {
    rendered = render_with_app(() => <NotificationsBanner api={api} />);
    return rendered.container;
}

function banner(container: HTMLElement): HTMLElement | null {
    return container.querySelector(".notifications-banner");
}

function button(container: HTMLElement, label: string): HTMLButtonElement {
    const found = [...container.querySelectorAll("button")].find(
        (element) => element.textContent === label,
    );
    if (found === undefined) {
        throw new Error(`No button ${label}`);
    }
    return found;
}

async function settle(): Promise<void> {
    await Promise.resolve();
    await Promise.resolve();
    flush();
}

describe("NotificationsBanner", () => {
    it("asks for permission the user has not given", () => {
        const container = render_banner(make_fake_notification_api("default"));
        expect(banner(container)?.textContent).toContain(
            "Zulip needs your permission to enable desktop notifications for important messages.",
        );
    });

    it.each(["granted", "denied"] as const)("does not ask once permission is %s", (permission) => {
        expect(banner(render_banner(make_fake_notification_api(permission)))).toBeNull();
    });

    it("leads to the notification settings", () => {
        const container = render_banner(make_fake_notification_api("default"));
        const link = banner(container)!.querySelector("a")!;
        expect(link.textContent).toBe("Customize notifications");
        expect(link.getAttribute("href")).toBe("#settings/notifications");
    });

    it("does not ask without the Notification API", () => {
        expect(banner(render_banner(undefined))).toBeNull();
    });

    it.each(["granted", "denied"] as const)(
        "closes once the user answers the browser's prompt: %s",
        async (answer) => {
            const api = make_fake_notification_api("default");
            api.request_permission_result = answer;
            const container = render_banner(api);
            button(container, "Enable notifications").click();
            flush();
            expect(button(container, "Enable notifications").disabled).toBe(true);
            await settle();
            expect(banner(container)).toBeNull();
            expect(api.permission()).toBe(answer);
        },
    );

    it("stays when the user closes the browser's prompt", async () => {
        const api = make_fake_notification_api("default");
        api.request_permission_result = "default";
        const container = render_banner(api);
        button(container, "Enable notifications").click();
        await settle();
        expect(banner(container)).not.toBeNull();
        expect(button(container, "Enable notifications").disabled).toBe(false);
    });

    it("closes for now", () => {
        const container = render_banner(make_fake_notification_api("default"));
        button(container, "Not now").click();
        flush();
        expect(banner(container)).toBeNull();
        expect(load_dont_ask_for_notifications()).toBe(false);
    });

    it("never asks again when told so", () => {
        const api = make_fake_notification_api("default");
        const container = render_banner(api);
        button(container, "Never ask on this computer").click();
        flush();
        expect(banner(container)).toBeNull();
        rendered?.dispose();
        expect(banner(render_banner(api))).toBeNull();
    });
});
