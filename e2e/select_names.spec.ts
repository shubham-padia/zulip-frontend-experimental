import type {Locator, Page} from "@playwright/test";

import {CHANNEL, expect, test, unique_topic} from "./fixtures.ts";
import {get_channel_id, send_channel_message} from "./zulip_api.ts";

test.use({user_email: "iago@zulip.com"});

// Along the first line, as a long name takes two in the sidebar.
async function drag_across(page: Page, element: Locator): Promise<void> {
    const box = (await element.boundingBox())!;
    const y = box.y + Math.min(box.height / 2, 8);
    await page.mouse.move(box.x + 2, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, y, {steps: 5});
    await page.mouse.move(box.x + box.width - 2, y, {steps: 5});
    await page.mouse.up();
}

const selected_text = async (page: Page): Promise<string> =>
    page.evaluate(() => document.getSelection()?.toString() ?? "");

test("dragging over a conversation's name selects it, and does not open it", async ({page, me}) => {
    const topic = unique_topic("a name long enough to drag over");
    const message_id = await send_channel_message(me, {channel: CHANNEL, topic}, "Hello.");
    const channel_id = await get_channel_id(me, CHANNEL);
    const url = `/#narrow/channel/${channel_id}-${CHANNEL}/near/${message_id}`;
    await page.goto(url);
    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    const names = [
        page.locator(".recipient-header-topic", {hasText: topic}),
        sidebar.locator(".topic-row .topic-name", {hasText: topic}),
    ];
    for (const name of names) {
        await expect(name).toBeInViewport();
        // The feed may still be finding its place, and messages of
        // other tests can move it.
        await expect(async () => {
            const box = await name.boundingBox();
            await page.waitForTimeout(200);
            expect(await name.boundingBox()).toEqual(box);
            // Pressing on selected text would drag that text.
            await page.evaluate(() => document.getSelection()?.empty());
            await drag_across(page, name);
            const text = (await selected_text(page)).trim();
            expect(text.length).toBeGreaterThan(5);
            expect(topic).toContain(text);
        }).toPass({timeout: 10_000});
        await expect(page).toHaveURL(url);
    }
    // A click still opens it.
    await names[1]!.click();
    await expect(page).toHaveURL(/\/topic\//);
});
