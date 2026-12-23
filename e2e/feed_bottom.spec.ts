import type {Page} from "@playwright/test";

import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {mark_as_read, send_channel_message} from "./zulip_api.ts";

test.use({user_email: "cordelia@zulip.com"});

// Where the first and the last message are, from the feed's top and
// bottom.
async function feed_edges(page: Page): Promise<{above: number; below: number}> {
    return page.locator(".message-feed-list").evaluate((feed) => {
        const rows = [...feed.querySelectorAll(".message-row")];
        const area = feed.getBoundingClientRect();
        return {
            above: rows[0]!.getBoundingClientRect().top - area.top,
            below: area.bottom - rows.at(-1)!.getBoundingClientRect().bottom,
        };
    });
}

test("the newest message stays next to the compose box", async ({page, me, othello}) => {
    const topic = unique_topic("bottom");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "The first message.");
    await open_topic(page, me, topic);
    const feed = page.locator(".message-feed");
    await expect(feed.getByText("The first message.")).toBeVisible();
    const below = async (): Promise<number> => (await feed_edges(page)).below;
    await expect.poll(below).toBeLessThan(16);
    expect((await feed_edges(page)).above).toBeGreaterThan(200);
    // The conversation's name stays above the empty space.
    const title_gap = async (): Promise<number> => {
        const list_box = (await feed.locator(".message-feed-list").boundingBox())!;
        const title_box = (await feed.locator(".sheet-title").boundingBox())!;
        return Math.round(list_box.y - title_box.y - title_box.height);
    };
    await expect.poll(title_gap).toBe(0);

    // The compose box takes its place from the empty space.
    await page.keyboard.press("r");
    const textarea = page.locator(".compose-textarea");
    await textarea.fill("One\nTwo\nThree\nFour");
    await expect.poll(below).toBeLessThan(16);
    await expect.poll(title_gap).toBe(0);
    await textarea.fill("Sent from here.");
    await page.getByRole("button", {name: "Send", exact: true}).click();
    await expect(feed.getByText("Sent from here.")).toBeInViewport();
    await expect.poll(below).toBeLessThan(16);

    // Also once the messages fill the feed, at whose end the user then
    // is again.
    await page.keyboard.press("Escape");
    for (let index = 0; index < 8; index += 1) {
        await send_channel_message(
            othello,
            {channel: CHANNEL, topic},
            `Reply ${index}.\n\nSecond line.\n\nThird line.`,
        );
    }
    await expect(async () => {
        await page.keyboard.press("End");
        await expect(feed.getByText("Reply 7.")).toBeInViewport({timeout: 500});
    }).toPass();
    await expect.poll(below).toBeLessThan(16);
    await expect(feed.getByText("The first message.")).not.toBeInViewport();
});

test("the button to the next conversation is beside the last message", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("beside");
    const message_id = await send_channel_message(
        me,
        {channel: CHANNEL, topic},
        "A long message. ".repeat(40),
    );
    await mark_as_read(me, [message_id]);
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await expect(row).toBeVisible();
    await send_channel_message(
        othello,
        {channel: CHANNEL, topic: unique_topic("unread")},
        "Something to read next.",
    );

    const button = page.locator(".scroll-to-bottom-button-next");
    await expect(button).toBeVisible();
    await expect
        .poll(async () => {
            const text_box = (await row.locator(".message-body p").boundingBox())!;
            const button_box = (await button.boundingBox())!;
            return button_box.x - text_box.x - text_box.width;
        })
        .toBeGreaterThanOrEqual(0);
    expect((await feed_edges(page)).below).toBeLessThan(16);
});

test("turning a phone keeps the selected message", async ({page, me, othello}) => {
    const topic = unique_topic("turning");
    for (let index = 0; index < 24; index += 1) {
        await send_channel_message(othello, {channel: CHANNEL, topic}, `Message ${index}.`);
    }
    const selected = page.locator(".message-row-selected");
    const landscape = {width: 844, height: 390};
    const portrait = {width: 390, height: 844};
    // Lets the feed settle, which could still select another message.
    const turn = async (size: {width: number; height: number}): Promise<void> => {
        await page.setViewportSize(size);
        await page.waitForTimeout(700);
    };
    await page.setViewportSize(landscape);
    await open_topic(page, me, topic);
    await page.keyboard.press("Escape");
    await expect(async () => {
        await page.keyboard.press("End");
        await expect(selected).toContainText("Message 23.", {timeout: 500});
    }).toPass();
    for (const size of [portrait, landscape, portrait]) {
        await turn(size);
        await expect(selected).toContainText("Message 23.");
        await expect(selected).toBeInViewport();
    }

    // Also one further up, which the user scrolled to.
    for (let index = 0; index < 14; index += 1) {
        await page.keyboard.press("k");
    }
    await expect(selected).toContainText("Message 9.");
    for (const size of [landscape, portrait]) {
        await turn(size);
        await expect(selected).toContainText("Message 9.");
        await expect(selected).toBeInViewport();
    }
});
