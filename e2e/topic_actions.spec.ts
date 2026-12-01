import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {get_channel_id, get_topic_message_ids, send_channel_message} from "./zulip_api.ts";

// Desdemona is an owner, who may resolve, move and delete topics.
// The tests change only topics of their own.
test.use({user_email: "desdemona@zulip.com", viewport: {width: 1440, height: 900}});

test("resolves a topic from its header, and unresolves it from its menu", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("resolve");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Done?");
    await open_topic(page, me, topic);
    const header = page.locator(".message-feed .recipient-header").first();
    await header.getByRole("button", {name: "Mark as resolved"}).click();

    // The view follows the topic to its resolved name.
    await expect(header.locator(".recipient-header-topic")).toHaveText(`✔ ${topic}`);
    await expect(page).toHaveURL(/\/topic\/.E2.9C.94.20e2e/);
    await expect
        .poll(async () => get_topic_message_ids(me, {channel: CHANNEL, topic: `✔ ${topic}`}))
        .toContain(message_id);
    await expect(header.getByRole("button", {name: "Mark as unresolved"})).toHaveAttribute(
        "aria-pressed",
        "true",
    );

    await header.getByRole("button", {name: "Topic actions"}).click();
    const menu = page.getByRole("menu", {name: `✔ ${topic}`});
    await menu.getByRole("menuitem", {name: "Mark as unresolved"}).click();
    await expect(header.locator(".recipient-header-topic")).toHaveText(topic);
    await expect
        .poll(async () => get_topic_message_ids(me, {channel: CHANNEL, topic}))
        .toContain(message_id);
});

test("follows a topic from its header, and mutes it out of the channel view", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("visibility");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Worth following.");
    await open_topic(page, me, topic);
    const header = page.locator(".message-feed .recipient-header").first();
    await header.getByRole("button", {name: "Follow topic"}).click();
    await expect(header.getByRole("button", {name: "Unfollow topic"})).toHaveAttribute(
        "aria-pressed",
        "true",
    );
    // The server keeps the policy.
    await page.reload();
    // Loading again from the shared server can take a while.
    await expect(header.getByRole("button", {name: "Unfollow topic"})).toBeVisible({
        timeout: 30_000,
    });

    await header.getByRole("button", {name: "Topic actions"}).click();
    const menu = page.getByRole("menu", {name: topic});
    await expect(menu.getByRole("menuitemradio", {name: "Follow"})).toHaveAttribute(
        "aria-checked",
        "true",
    );
    await menu.getByRole("menuitemradio", {name: "Mute"}).click();
    await expect(header.getByRole("button", {name: "Follow topic"})).toBeVisible();

    const channel_id = await get_channel_id(me, CHANNEL);
    await page.goto(`/#narrow/channel/${channel_id}-${CHANNEL}`);
    await expect(page.locator(".message-feed .recipient-header").first()).toBeVisible();
    await expect(
        page.locator(".message-feed .recipient-header-topic", {hasText: topic}),
    ).toHaveCount(0);
});

test("Shift+M mutes the selected message's topic, and unmutes it", async ({page, me, othello}) => {
    const topic = unique_topic("shift m");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Too noisy.");
    await open_topic(page, me, topic);
    const header = page.locator(".message-feed .recipient-header").first();
    await expect(page.locator(".message-feed .message-row")).toHaveCount(1);
    await page.locator("body").press("Shift+M");
    await header.getByRole("button", {name: "Topic actions"}).click();
    const menu = page.getByRole("menu", {name: topic});
    await expect(menu.getByRole("menuitemradio", {name: "Mute"})).toHaveAttribute(
        "aria-checked",
        "true",
    );
    await page.keyboard.press("Escape");
    await page.locator("body").press("Shift+M");
    await header.getByRole("button", {name: "Topic actions"}).click();
    await expect(menu.getByRole("menuitemradio", {name: "Default"})).toHaveAttribute(
        "aria-checked",
        "true",
    );
});

test("deletes a topic after asking", async ({page, me, othello}) => {
    const topic = unique_topic("delete");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Delete me.");
    await open_topic(page, me, topic);
    const header = page.locator(".message-feed .recipient-header").first();
    await header.getByRole("button", {name: "Topic actions"}).click();
    const menu = page.getByRole("menu", {name: topic});
    await menu.getByRole("menuitem", {name: "Delete topic"}).click();
    await expect(
        menu.getByText(`Are you sure you want to permanently delete ${topic}?`),
    ).toBeVisible();
    await menu.getByRole("menuitem", {name: "Delete", exact: true}).click();
    await expect(page.locator(".message-feed .message-row")).toHaveCount(0);
    await expect.poll(async () => get_topic_message_ids(me, {channel: CHANNEL, topic})).toEqual([]);
});
