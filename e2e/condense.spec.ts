import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {
    get_channel_id,
    get_message_flags,
    send_channel_message,
    update_message_flags,
} from "./zulip_api.ts";

test.use({user_email: "cordelia@zulip.com"});

// Taller than any cutoff: 80 paragraphs.
const LONG_CONTENT = Array.from({length: 80}, (_, index) => `Line ${index + 1}.`).join("\n\n");

test("condenses a long message, with Show more and Show less", async ({page, me, othello}) => {
    const topic = unique_topic("condense");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, LONG_CONTENT);
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    const clip = row.locator(".message-length-clip");
    await expect(clip).toHaveClass(/message-length-condensed/);
    await expect(row.getByText("Line 80.")).not.toBeInViewport();
    await row.getByRole("button", {name: "Show more"}).click();
    await expect(clip).not.toHaveClass(/message-length-condensed/);
    await row.getByRole("button", {name: "Show less"}).click();
    await expect(clip).toHaveClass(/message-length-condensed/);
});

test("Show more on the newest message keeps the feed still", async ({page, me, othello}) => {
    const topic = unique_topic("condense");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, LONG_CONTENT);
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    // Condensed, the message fits, so the feed shows its bottom.
    await expect(row.getByText("Line 1.", {exact: true})).toBeInViewport();
    await row.getByRole("button", {name: "Show more"}).click();
    await expect(row.getByRole("button", {name: "Show less"})).toBeVisible();
    // The feed would move in the frames after the message grows.
    await page.evaluate(
        async () =>
            new Promise((resolve) => {
                requestAnimationFrame(() => requestAnimationFrame(resolve));
            }),
    );
    await expect(row.getByText("Line 1.", {exact: true})).toBeInViewport();
    await expect(row.getByText("Line 80.")).not.toBeInViewport();
});

test("Show less at the end of a long message shows its start", async ({page, me, othello}) => {
    const topic = unique_topic("condense");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, LONG_CONTENT);
    // Messages below, which would fill the screen.
    for (let i = 0; i < 20; i += 1) {
        await send_channel_message(othello, {channel: CHANNEL, topic}, `After ${i}.\n\nMore.`);
    }
    const channel_id = await get_channel_id(me, CHANNEL);
    await page.goto(
        `/#narrow/channel/${channel_id}-${CHANNEL}/topic/${encodeURIComponent(topic)}/near/${message_id}`,
    );
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await row.getByRole("button", {name: "Show more"}).click();
    const show_less = row.getByRole("button", {name: "Show less"});
    await show_less.scrollIntoViewIfNeeded();
    await expect(row.getByText("Line 1.", {exact: true})).not.toBeInViewport();
    await show_less.click();
    await expect(row.getByText("Line 1.", {exact: true})).toBeInViewport();
});

test("collapses a message from its menu and with -, saved on the server", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("collapse");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Fold me.");
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await expect(row.getByText("Fold me.")).toBeVisible();

    await row.hover();
    await row.getByRole("button", {name: "Message actions"}).click();
    await page.getByRole("menuitem", {name: "Collapse message"}).click();
    const bar = row.locator(".message-collapsed-bar");
    await expect(bar).toBeVisible();
    await expect(row.getByText("Fold me.")).toHaveCount(0);
    await expect.poll(async () => get_message_flags(me, message_id)).toContain("collapsed");

    await bar.click();
    await expect(row.getByText("Fold me.")).toBeVisible();
    await expect.poll(async () => get_message_flags(me, message_id)).not.toContain("collapsed");

    await page.keyboard.press("-");
    await expect(bar).toBeVisible();
    await expect.poll(async () => get_message_flags(me, message_id)).toContain("collapsed");

    // The flag lasts.
    await page.reload();
    await expect(bar).toBeVisible();

    // Another client's change shows live.
    await update_message_flags(me, [message_id], "remove", "collapsed");
    await expect(row.getByText("Fold me.")).toBeVisible();
    await update_message_flags(me, [message_id], "add", "collapsed");
    await expect(bar).toBeVisible();
});
