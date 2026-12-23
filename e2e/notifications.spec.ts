import type {Page} from "@playwright/test";
import * as z from "zod/mini";

import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {
    mark_direct_messages_as_read,
    send_channel_message,
    send_direct_message,
} from "./zulip_api.ts";

test.use({user_email: "hamlet@zulip.com"});

const recorded_schema = z.array(
    z.object({title: z.string(), body: z.nullable(z.string()), tag: z.nullable(z.string())}),
);

// Records the notifications the app creates, while still creating
// them, so that a test can read them and click one.
async function record_notifications(page: Page): Promise<void> {
    await page.addInitScript(() => {
        const recorded: {title: string; body: string | null; tag: string | null}[] = [];
        const created: Notification[] = [];
        const recording = new Proxy(Notification, {
            construct(target, args: [string, NotificationOptions?]) {
                const notification = Reflect.construct(target, args);
                const [title, options] = args;
                // The app's check for support creates an empty one.
                if (title !== "") {
                    recorded.push({title, body: options?.body ?? null, tag: options?.tag ?? null});
                    created.push(notification);
                }
                return notification;
            },
            // Static members of Notification need it as `this`.
            get(target, property): unknown {
                const value: unknown = Reflect.get(target, property);
                return typeof value === "function"
                    ? Function.prototype.bind.call(value, target)
                    : value;
            },
        });
        Object.defineProperties(window, {
            Notification: {value: recording},
            recorded_notifications: {value: recorded},
            click_last_notification: {
                value() {
                    created.at(-1)?.dispatchEvent(new Event("click"));
                },
            },
        });
    });
}

async function recorded_notifications(page: Page): Promise<z.infer<typeof recorded_schema>> {
    const json = await page.evaluate(() =>
        JSON.stringify(Reflect.get(window, "recorded_notifications")),
    );
    return z.parse(recorded_schema, JSON.parse(json));
}

async function click_last_notification(page: Page): Promise<void> {
    await page.evaluate(() => {
        const click: unknown = Reflect.get(window, "click_last_notification");
        if (typeof click === "function") {
            Reflect.apply(click, undefined, []);
        }
    });
}

test("asks for permission to show desktop notifications", async ({page, me}) => {
    await open_topic(page, me, unique_topic("permission"));
    const banner = page.getByRole("region", {name: "Desktop notifications"});
    await expect(banner).toContainText(
        "Zulip needs your permission to enable desktop notifications for important messages.",
    );
    await banner.getByRole("button", {name: "Not now"}).click();
    await expect(banner).toBeHidden();
});

test("a direct message from another user shows a desktop notification", async ({
    page,
    context,
    me,
    othello,
}) => {
    // A link to a message reads nothing while messages above it are
    // unread, such as those that other tests sent.
    await mark_direct_messages_as_read(me);
    await context.grantPermissions(["notifications"]);
    await record_notifications(page);
    const topic = unique_topic("notifications");
    await send_channel_message(me, {channel: CHANNEL, topic}, "Waiting for news.");
    await open_topic(page, me, topic);
    await expect(page.locator(".message-feed")).toContainText("Waiting for news.");
    // With permission granted, the banner does not ask.
    await expect(page.getByRole("region", {name: "Desktop notifications"})).toBeHidden();

    const content = `News from Othello ${topic}`;
    const message_id = await send_direct_message(othello, [me.user_id], content);
    await expect
        .poll(async () => recorded_notifications(page))
        .toEqual([
            {title: `${othello.full_name} (to you)`, body: content, tag: String(message_id)},
        ]);

    await click_last_notification(page);
    // The conversation, at the message.
    await expect(page).toHaveURL(new RegExp(`#narrow/dm/[\\d,]+-dm/near/${message_id}$`));
    await expect(page.locator(".message-feed")).toContainText(content);

    // A message in the conversation the user is looking at does not
    // notify.
    await send_direct_message(othello, [me.user_id], "Seen right away.");
    await expect(page.locator(".message-feed")).toContainText("Seen right away.");
    // Longer than the app waits for the message to be read.
    await page.waitForTimeout(1500);
    expect(await recorded_notifications(page)).toHaveLength(1);
});
