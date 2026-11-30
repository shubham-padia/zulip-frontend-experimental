import type {Page} from "@playwright/test";

import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {
    type ZulipUser,
    get_enter_sends,
    get_raw_content,
    get_topic_message_ids,
    send_channel_message,
    set_enter_sends,
} from "./zulip_api.ts";

test.use({user_email: "AARON@zulip.com"});

// Holds each message send until the local echo has been checked, so
// that a fast server cannot replace the echo before the test sees it.
async function hold_sends(page: Page): Promise<() => void> {
    const {promise: released, resolve} = Promise.withResolvers<undefined>();
    await page.route("**/api/v1/messages", async (route) => {
        if (route.request().method() === "POST") {
            await released;
        }
        await route.fallback();
    });
    return () => {
        resolve(undefined);
    };
}

async function open_new_topic(page: Page, me: ZulipUser, topic: string): Promise<void> {
    // Seed the topic, so that its view opens with a message in it.
    await send_channel_message(me, {channel: CHANNEL, topic}, "Start of the topic.");
    await open_topic(page, me, topic);
    await expect(page.locator(".message-feed").getByText("Start of the topic.")).toBeVisible();
}

for (const enter_sends of [true, false]) {
    test(`sends with ${enter_sends ? "Enter" : "Ctrl+Enter"} when enter_sends is ${enter_sends}`, async ({
        page,
        me,
    }) => {
        const original = await get_enter_sends(me);
        await set_enter_sends(me, enter_sends);
        try {
            const topic = unique_topic("compose");
            await open_new_topic(page, me, topic);
            const release = await hold_sends(page);

            const textarea = page.getByRole("textbox", {name: "Message"});
            await textarea.fill("First line");
            // The other key adds a line break instead of sending.
            await textarea.press(enter_sends ? "Control+Enter" : "Enter");
            await textarea.pressSequentially("second line");
            await expect(textarea).toHaveValue("First line\nsecond line");
            await textarea.press(enter_sends ? "Enter" : "Control+Enter");

            const feed = page.locator(".message-feed");
            const echo = feed.locator(".message-row-local-echo");
            await expect(echo).toContainText("second line");
            await expect(textarea).toHaveValue("");

            release();
            await expect(echo).toHaveCount(0);
            const sent = feed.locator(".message-row", {hasText: "second line"});
            await expect(sent).toHaveCount(1);
            const message_ids = await get_topic_message_ids(me, {channel: CHANNEL, topic});
            const sent_id = message_ids.at(-1)!;
            await expect(sent).toHaveAttribute("data-message-id", String(sent_id));
            expect(await get_raw_content(me, sent_id)).toBe("First line\nsecond line");
        } finally {
            await set_enter_sends(me, original);
        }
    });
}
