import type {Locator} from "@playwright/test";

import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {
    archive_channel,
    create_channel,
    get_channel_id,
    get_topic_message_ids,
    mark_onboarding_step_as_read,
    send_channel_message,
} from "./zulip_api.ts";

// Desdemona is an owner, who may resolve, move and delete topics.
// The tests change only topics of their own.
test.use({user_email: "desdemona@zulip.com", viewport: {width: 1440, height: 900}});

test("resolves a topic from its header, and unresolves it from its menu", async ({
    page,
    me,
    othello,
}) => {
    // Resolving a topic for the first time explains it instead.
    await mark_onboarding_step_as_read(me, "intro_resolve_topic");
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

test("follows a topic from its menu, and mutes it out of the channel view", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("visibility");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Worth following.");
    await open_topic(page, me, topic);
    const header = page.locator(".message-feed .recipient-header").first();
    const menu = page.getByRole("menu", {name: topic});
    await header.getByRole("button", {name: "Topic actions"}).click();
    // The menu closes before the server has saved the policy.
    const saved = page.waitForResponse((response) => response.url().endsWith("/user_topics"));
    await menu.getByRole("menuitemradio", {name: "Follow"}).click();
    await expect(menu).toBeHidden();
    await saved;
    // The server keeps the policy. Loading again from the shared
    // server can take a while.
    await page.reload();
    await header.getByRole("button", {name: "Topic actions"}).click({timeout: 30_000});
    await expect(menu.getByRole("menuitemradio", {name: "Follow"})).toHaveAttribute(
        "aria-checked",
        "true",
    );
    await menu.getByRole("menuitemradio", {name: "Mute"}).click();
    await expect(menu).toBeHidden();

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
    const question = page.getByRole("group", {
        name: `Are you sure you want to permanently delete ${topic}?`,
    });
    await question.getByRole("button", {name: "Delete", exact: true}).click();
    await expect(page.locator(".message-feed .message-row")).toHaveCount(0);
    await expect.poll(async () => get_topic_message_ids(me, {channel: CHANNEL, topic})).toEqual([]);
});

test("a long channel name shows whole beside a short topic, and shares its room with a long one", async ({
    page,
    me,
}) => {
    await page.setViewportSize({width: 1000, height: 800});
    const word = `names${Date.now().toString(36)}`;
    const channel = unique_topic("long name of infrastructure channel");
    const channel_id = await create_channel(me, channel);
    try {
        await send_channel_message(me, {channel, topic: "RFC"}, word);
        await send_channel_message(
            me,
            {channel, topic: "Postmortem of the messages delayed for eleven minutes today"},
            word,
        );
        await page.goto(`/#narrow/search/${word}`);
        const header = (topic: string): Locator =>
            page.locator(".message-feed .recipient-header", {hasText: channel}).filter({
                hasText: topic,
            });
        const channel_label = header("RFC").locator(".recipient-header-channel-label");
        await expect(channel_label).toBeVisible();
        expect(
            await channel_label.evaluate((label) => label.scrollWidth - label.clientWidth),
        ).toBeLessThanOrEqual(1);

        const channel_box = await header("Postmortem")
            .locator(".recipient-header-channel-name")
            .boundingBox();
        const topic_box = await header("Postmortem")
            .locator(".recipient-header-topic")
            .boundingBox();
        // The icon has 48px to itself, in line with the senders' pictures.
        const name_width = (channel_box?.width ?? 0) - 48;
        expect(Math.abs(name_width - (topic_box?.width ?? 0))).toBeLessThan(2);
    } finally {
        await archive_channel(me, channel_id);
    }
});

test.describe("on a phone", () => {
    test.use({viewport: {width: 375, height: 760}});

    test("the move dialog gives the topic its own row", async ({page, me, othello}) => {
        const topic = unique_topic("move phone");
        await send_channel_message(othello, {channel: CHANNEL, topic}, "Where does this go?");
        await open_topic(page, me, topic);
        const header = page.locator(".message-feed .recipient-header").first();
        await header.getByRole("button", {name: "Topic actions"}).click();
        await page
            .getByRole("menu", {name: topic})
            .getByRole("menuitem", {name: "Move topic"})
            .click();
        const dialog = page.locator(".message-move-dialog");
        const channel = dialog.locator(".channel-picker-button");
        const topic_field = dialog.getByRole("combobox", {name: "Topic"});
        await expect(topic_field).toHaveValue(topic);
        const [channel_box, topic_box] = await Promise.all([
            channel.boundingBox(),
            topic_field.boundingBox(),
        ]);
        expect(topic_box!.y).toBeGreaterThanOrEqual(channel_box!.y + channel_box!.height);
        // The topic field takes the dialog's width, less its padding.
        expect(topic_box!.width).toBeGreaterThan(375 - 100);
        await dialog.getByRole("button", {name: "Cancel"}).click();
        await expect(dialog).toBeHidden();
    });
});
