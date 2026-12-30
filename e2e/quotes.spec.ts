import type {Page} from "@playwright/test";

import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import type {ZulipUser} from "./zulip_api.ts";
import {get_channel_id, send_channel_message} from "./zulip_api.ts";

test.use({user_email: "hamlet@zulip.com"});

const LONG_TEXT = Array.from({length: 30}, (_, index) => `Paragraph ${index}.`).join("\n\n");

// Othello writes the text, which I quote, and answer.
async function quote_and_open(
    page: Page,
    me: ZulipUser,
    othello: ZulipUser,
    text: string,
    earlier_messages: readonly string[] = [],
): Promise<number> {
    const topic = unique_topic("quote line");
    const to = {channel: CHANNEL, topic};
    for (const content of earlier_messages) {
        await send_channel_message(othello, to, content);
    }
    const quoted_id = await send_channel_message(othello, to, text);
    const channel_id = await get_channel_id(me, CHANNEL);
    const url = `#narrow/channel/${channel_id}-${CHANNEL}/topic/${encodeURIComponent(topic)}/near/${quoted_id}`;
    const message_id = await send_channel_message(
        me,
        to,
        `@_**${othello.full_name}|${othello.user_id}** [said](${url}):\n\`\`\`quote\n${text}\n\`\`\`\nMy answer.`,
    );
    await open_topic(page, me, topic);
    return message_id;
}

test("a quote opens in place by click and by key", async ({page, me, othello}) => {
    const message_id = await quote_and_open(page, me, othello, "First words.\n\n* and a list");
    const row = page.locator(`.message-row[data-message-id="${message_id}"]`);
    const toggle = row.getByRole("button", {name: /^Quoted message from /});
    const quote = row.locator(".quoted-message");
    await expect(row.getByText("My answer.")).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(quote).toBeHidden();

    await row.locator(".quote-source").click({position: {x: 400, y: 16}});
    await expect(quote).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    // The click did not reply to the message.
    await expect(page.getByRole("textbox", {name: "Message"})).toHaveCount(0);

    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(quote).toBeHidden();
    await page.keyboard.press("Space");
    await expect(quote).toBeVisible();
});

test("copying a message copies its closed quote", async ({page, context, me, othello}) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const message_id = await quote_and_open(page, me, othello, "First words.\n\nMore words.");
    const content = page.locator(`.message-row[data-message-id="${message_id}"] .message-content`);
    await expect(content).toBeVisible();
    async function copied_text(): Promise<string> {
        await content.evaluate((element) => {
            document.getSelection()!.selectAllChildren(element);
        });
        await page.keyboard.press("ControlOrMeta+c");
        return page.evaluate(async () => navigator.clipboard.readText());
    }
    expect((await copied_text()).trim()).toBe(
        `${othello.full_name} said:\n\nFirst words.\n\nMore words.\n\nMy answer.`,
    );
    await expect(content.locator(".quoted-message")).toBeHidden();
});

test("a long quote opens whole, without Show more", async ({page, me, othello}) => {
    // Messages that don't fill the feed sit at its end, where one that
    // grows moves up.
    const message_id = await quote_and_open(page, me, othello, LONG_TEXT, [LONG_TEXT, LONG_TEXT]);
    const row = page.locator(`.message-row[data-message-id="${message_id}"]`);
    const line = row.locator(".quote-source");
    await expect(line).toBeVisible();
    await expect(row.getByRole("button", {name: "Show more"})).toHaveCount(0);
    await page.keyboard.press("End");
    await expect(line).toBeInViewport({ratio: 1});
    // The feed settles at its end.
    await page.waitForTimeout(500);
    const top_before = (await line.boundingBox())!.y;

    await row.getByRole("button", {name: /^Quoted message from /}).click();
    await expect(row.getByRole("button", {name: "Show less"})).toBeAttached();
    await expect(row.getByText("Paragraph 0.", {exact: true})).toBeVisible();
    // It opens below the line, which stays where it was clicked.
    expect(Math.abs((await line.boundingBox())!.y - top_before)).toBeLessThan(2);
});

test("on a phone, a quote's first words have a line of their own", async ({page, me, othello}) => {
    await page.setViewportSize({width: 375, height: 700});
    const message_id = await quote_and_open(page, me, othello, LONG_TEXT);
    const line = page.locator(`.message-row[data-message-id="${message_id}"] .quote-source`);
    await expect(line).toBeVisible();
    // The offer above the feed leaves too little of it on this screen.
    await page.getByRole("button", {name: "Not now"}).click();
    await expect(line).toBeInViewport({ratio: 1});
    const box = (await line.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    await line.click({position: {x: 100, y: box.height - 8}});
    await expect(page.getByText("Paragraph 0.", {exact: true}).last()).toBeInViewport();
});
