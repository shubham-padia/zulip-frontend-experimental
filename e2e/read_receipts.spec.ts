import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {dev_login, mark_as_read, send_channel_message} from "./zulip_api.ts";

test.use({user_email: "cordelia@zulip.com"});

test("lists who has read a message, and opens their user card", async ({page, me, othello}) => {
    const topic = unique_topic("read receipts");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Read me.");
    const hamlet = await dev_login("hamlet@zulip.com");
    await mark_as_read(hamlet, [message_id]);
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await row.hover();
    await row.getByRole("button", {name: "Message actions"}).click();
    await page.getByRole("menuitem", {name: "View read receipts"}).click();

    const dialog = page.getByRole("dialog", {name: "Read receipts"});
    await expect(dialog).toBeVisible();
    // The user's own view marks the message as read too.
    await expect(dialog.locator(".read-receipts-name")).toContainText([hamlet.full_name]);
    await expect(dialog.locator(".read-receipts-info")).toHaveText(
        /^This message has been read by \d+ (person|people):$/,
    );

    await dialog.getByRole("button", {name: hamlet.full_name}).click();
    const card = page.getByRole("dialog", {name: hamlet.full_name});
    await expect(card).toBeVisible();
    await expect(card.getByRole("menuitem", {name: "Send direct message"})).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(card).toHaveCount(0);
    await expect(dialog).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
});

test("Shift+V toggles the selected message's read receipts", async ({page, me, othello}) => {
    const topic = unique_topic("read receipts hotkey");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Nobody yet.");
    await open_topic(page, me, topic);
    await expect(page.locator(".message-feed .message-row")).toHaveCount(1);
    await page.keyboard.press("Shift+V");
    const dialog = page.getByRole("dialog", {name: "Read receipts"});
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(".read-receipts-info")).toBeVisible();
    await page.keyboard.press("Shift+V");
    await expect(dialog).toHaveCount(0);
});
