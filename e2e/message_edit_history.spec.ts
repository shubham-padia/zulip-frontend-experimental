import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {edit_message, move_message, send_channel_message} from "./zulip_api.ts";

test.use({user_email: "shiva@zulip.com"});

test("shows the edit and move history of a message, live", async ({page, me}) => {
    const topic = unique_topic("history");
    const message_id = await send_channel_message(me, {channel: CHANNEL, topic}, "Frist post.");
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await expect(row.locator(".message-body")).toHaveText("Frist post.");
    await expect(row.locator(".message-edited-notice")).toHaveCount(0);

    await edit_message(me, message_id, "First post.");
    const notice = row.getByRole("button", {name: "(edited)"});
    await expect(notice).toBeVisible();
    await notice.hover();
    await expect(page.getByRole("tooltip")).toContainText("View edit history");
    await expect(page.getByRole("tooltip")).toContainText(/Last edited today at/);

    await notice.click();
    const dialog = page.locator("dialog.edit-history");
    await expect(page.getByRole("dialog", {name: "Message edit history"})).toBeVisible();
    const versions = dialog.locator(".edit-history-version");
    await expect(versions).toHaveCount(2);
    await expect(versions.nth(0)).toContainText("Posted by");
    await expect(versions.nth(0)).toContainText("Frist post.");
    await expect(versions.nth(1)).toContainText("Edited by");
    await expect(versions.nth(1).locator(".highlight_text_inserted")).toHaveText("First");
    await expect(versions.nth(1).locator(".highlight_text_deleted")).toHaveText("Frist");

    // The open overlay follows a move of the message.
    const new_topic = `${topic} moved`;
    await move_message(me, message_id, new_topic);
    await expect(page.getByRole("dialog", {name: "Message edit and move history"})).toBeVisible();
    await expect(versions).toHaveCount(3);
    await expect(versions.nth(2)).toContainText("Moved by");
    await expect(versions.nth(2).locator("ins")).toHaveText(new_topic);
    await expect(versions.nth(2).locator("del")).toHaveText(topic);

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
});

test("marks a moved message and opens its history with Shift+H", async ({page, me}) => {
    const topic = unique_topic("moved");
    const message_id = await send_channel_message(me, {channel: CHANNEL, topic}, "Move me.");
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    // The server can cache a message as it was before a change that
    // comes right after it was sent.
    await open_topic(page, me, topic);
    await expect(row).toBeVisible();
    const new_topic = `${topic} elsewhere`;
    await move_message(me, message_id, new_topic);
    await open_topic(page, me, new_topic);
    await expect(row.getByRole("button", {name: "(moved)"})).toBeVisible();
    // The click also opens the compose box, which Esc closes.
    await row.click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Shift+H");
    const dialog = page.getByRole("dialog", {name: "Message move history"});
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(".edit-history-version")).toHaveCount(2);
    await dialog.getByRole("button", {name: "Close"}).click();
    await expect(dialog).toHaveCount(0);
});
