import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {
    type ZulipUser,
    dev_login,
    get_channel_id,
    get_message_flags,
    mark_all_as_read,
    send_channel_message,
    set_mark_read_on_scroll_policy,
    update_message_flags,
} from "./zulip_api.ts";

// Othello reads; Iago sends. No other file logs in as Othello, so
// changes to his settings do not reach other tests.
test.use({user_email: "othello@zulip.com"});

let iago: ZulipUser;

test.beforeAll(async () => {
    iago = await dev_login("iago@zulip.com");
});

test.afterEach(async ({me}) => {
    await set_mark_read_on_scroll_policy(me, 1);
});

test("with the setting at never, messages stay unread until the banner marks them", async ({
    page,
    me,
}) => {
    await set_mark_read_on_scroll_policy(me, 3);
    const topic = unique_topic("never");
    const message_id = await send_channel_message(iago, {channel: CHANNEL, topic}, "Unread.");
    await open_topic(page, me, topic);

    const feed = page.locator(".message-feed");
    const row = feed.locator(`.message-row[data-message-id="${message_id}"]`);
    await expect(row).toBeInViewport();
    const banner = feed.locator(".mark-read-banner");
    await expect(banner).toHaveText(/^1 unread\./);
    const topic_row = page
        .getByRole("navigation", {name: "Channels and topics"})
        .locator(".topic-row", {hasText: topic});
    await expect(topic_row.locator(".unread-count")).toHaveText("1");
    expect(await get_message_flags(me, message_id)).not.toContain("read");

    await banner.getByRole("button", {name: "Mark as read"}).click();
    await expect(banner).toHaveText(/^1 message marked as read/);
    await expect(topic_row.locator(".unread-count")).toHaveText("");
    await expect.poll(async () => get_message_flags(me, message_id)).toContain("read");

    await banner.getByRole("button", {name: "Undo"}).click();
    await expect(banner).toHaveText(/^1 unread\./);
    await expect(topic_row.locator(".unread-count")).toHaveText("1");
    await expect.poll(async () => get_message_flags(me, message_id)).not.toContain("read");
});

test("the strip does not move the messages as it comes and goes", async ({page, me}) => {
    const topic = unique_topic("strip");
    const message_ids: number[] = [];
    for (let i = 1; i <= 30; i += 1) {
        message_ids.push(await send_channel_message(iago, {channel: CHANNEL, topic}, `Row ${i}.`));
    }
    await update_message_flags(me, message_ids, "add", "read");
    await open_topic(page, me, topic);
    const feed = page.locator(".message-feed");
    const row = feed.locator(`.message-row[data-message-id="${message_ids[25]!}"]`);
    await expect(feed.locator(`[data-message-id="${message_ids[29]!}"]`)).toBeInViewport();
    const top = async (): Promise<number> => Math.round((await row.boundingBox())!.y);
    const top_before = await top();

    await page.keyboard.press("Shift+U");
    const banner = feed.locator(".mark-read-banner");
    await expect(banner).toBeVisible();
    await expect.poll(top).toBe(top_before);
    await banner.getByRole("button", {name: "Mark as read"}).click();
    await expect(banner).toHaveCount(0, {timeout: 15_000});
    await expect.poll(top).toBe(top_before);
});

test("changing the setting elsewhere applies to the open feed", async ({page, me}) => {
    await set_mark_read_on_scroll_policy(me, 3);
    const topic = unique_topic("setting");
    const first_id = await send_channel_message(iago, {channel: CHANNEL, topic}, "First.");
    await open_topic(page, me, topic);
    const feed = page.locator(".message-feed");
    await expect(feed.locator(".mark-read-banner")).toBeVisible();

    await set_mark_read_on_scroll_policy(me, 1);
    await expect(feed.locator(".mark-read-banner")).toHaveCount(0);
    await expect.poll(async () => get_message_flags(me, first_id)).toContain("read");

    const second_id = await send_channel_message(iago, {channel: CHANNEL, topic}, "Second.");
    await expect(feed.locator(`.message-row[data-message-id="${second_id}"]`)).toBeInViewport();
    await expect.poll(async () => get_message_flags(me, second_id)).toContain("read");
});

// In a channel of its own, since messages of other tests would push this
// one away from the bottom of the feed, where messages are read.
test("only in conversation views marks topics but not channels", async ({
    page,
    me,
    small_channel: {name: channel, channel_id},
}) => {
    await set_mark_read_on_scroll_policy(me, 2);
    const topic = unique_topic("conversation");
    const message_id = await send_channel_message(iago, {channel, topic}, "Hello.");
    await page.goto(`/#narrow/channel/${channel_id}`);

    const feed = page.locator(".message-feed");
    await expect(feed.locator(`.message-row[data-message-id="${message_id}"]`)).toBeVisible();
    await feed.locator(".mark-read-banner-details-button").click();
    await expect(page.getByRole("dialog", {name: "Why messages stay unread"})).toHaveText(
        /because this is not a conversation view/,
    );
    await page.keyboard.press("Escape");
    expect(await get_message_flags(me, message_id)).not.toContain("read");

    await page.goto(`/#narrow/channel/${channel_id}/topic/${topic}`);
    await expect(feed.locator(`.message-row[data-message-id="${message_id}"]`)).toBeVisible();
    await expect.poll(async () => get_message_flags(me, message_id)).toContain("read");
    await expect(feed.locator(".mark-read-banner")).toHaveCount(0);
});

// As the web app's mark-messages-read-near end-to-end test.
test("a link to a message leaves the unread messages above it unread", async ({page, me}) => {
    const topic = unique_topic("near");
    const message_ids: number[] = [];
    for (let i = 1; i <= 25; i += 1) {
        message_ids.push(
            await send_channel_message(iago, {channel: CHANNEL, topic}, `Message ${i}.\n\nMore.`),
        );
    }
    const first_id = message_ids[0]!;
    const last_id = message_ids.at(-1)!;
    const channel_id = await get_channel_id(me, CHANNEL);
    await page.goto(
        `/#narrow/channel/${channel_id}-${CHANNEL}/topic/${encodeURIComponent(topic)}/near/${last_id}`,
    );
    const feed = page.locator(".message-feed");
    await expect(feed.locator(`.message-row[data-message-id="${last_id}"]`)).toBeInViewport();
    // The banner shows once the feed decided to mark nothing.
    await expect(feed.locator(".mark-read-banner")).toBeVisible();
    expect(await get_message_flags(me, last_id)).not.toContain("read");

    // The first unread message, once seen, lets it go on.
    await page.keyboard.press("Home");
    await expect(feed.locator(`.message-row[data-message-id="${first_id}"]`)).toBeInViewport();
    await page.keyboard.press("j");
    await expect.poll(async () => get_message_flags(me, first_id)).toContain("read");
    await expect(feed.locator(".mark-read-banner")).toHaveCount(0);
});

test("messages are read as the user moves past them, and all of them at the end", async ({
    page,
    me,
}) => {
    const topic = unique_topic("moving");
    const message_ids: number[] = [];
    // Enough that the scroll below does not reach the end.
    for (let i = 1; i <= 40; i += 1) {
        message_ids.push(await send_channel_message(iago, {channel: CHANNEL, topic}, `Row ${i}.`));
    }
    const [first_id, second_id] = message_ids;
    await open_topic(page, me, topic);
    const feed = page.locator(".message-feed");
    await expect(feed.locator(`.message-row[data-message-id="${second_id}"]`)).toBeInViewport();
    await page.keyboard.press("j");
    await expect.poll(async () => get_message_flags(me, first_id!)).toContain("read");
    expect(await get_message_flags(me, second_id!)).not.toContain("read");

    await feed.hover();
    await page.mouse.wheel(0, 300);
    await expect.poll(async () => get_message_flags(me, second_id!)).toContain("read");
    expect(await get_message_flags(me, message_ids.at(-1)!)).not.toContain("read");

    await page.keyboard.press("End");
    for (const message_id of [message_ids[35]!, message_ids.at(-1)!]) {
        await expect.poll(async () => get_message_flags(me, message_id)).toContain("read");
    }
});

test("messages marked as unread in another window stay unread", async ({page, me}) => {
    const topic = unique_topic("elsewhere");
    const first_id = await send_channel_message(iago, {channel: CHANNEL, topic}, "First.");
    const last_id = await send_channel_message(iago, {channel: CHANNEL, topic}, "Last.");
    await open_topic(page, me, topic);
    await expect.poll(async () => get_message_flags(me, last_id)).toContain("read");
    await update_message_flags(me, [first_id, last_id], "remove", "read");
    const topic_row = page
        .getByRole("navigation", {name: "Channels and topics"})
        .locator(".topic-row", {hasText: topic});
    await expect(topic_row.locator(".unread-count")).toHaveText("2");

    // Coming back to the window reads them.
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(topic_row.locator(".unread-count")).toHaveText("");
});

test("the Mentions view does not mark messages as read", async ({page, me}) => {
    await mark_all_as_read(me);
    const topic = unique_topic("mention");
    const message_id = await send_channel_message(
        iago,
        {channel: CHANNEL, topic},
        `@**${me.full_name}** a mention.`,
    );
    await page.goto("/#narrow/is/mentioned");

    const feed = page.locator(".message-feed");
    await expect(feed.locator(`.message-row[data-message-id="${message_id}"]`)).toBeVisible();
    await feed.locator(".mark-read-banner-details-button").click();
    await expect(page.getByRole("dialog", {name: "Why messages stay unread"})).toHaveText(
        /To preserve your reading state, this view does not mark messages as read\./,
    );
    await page.keyboard.press("Escape");
    expect(await get_message_flags(me, message_id)).not.toContain("read");

    // Its own conversation reads it.
    await open_topic(page, me, topic);
    await expect.poll(async () => get_message_flags(me, message_id)).toContain("read");
});
