import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {dev_login, mark_as_read, send_channel_message} from "./zulip_api.ts";

test.use({user_email: "cordelia@zulip.com"});

test("the menu says who has read a message, and opens their user card", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("read receipts");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Read me.");
    const hamlet = await dev_login("hamlet@zulip.com");
    await mark_as_read(hamlet, [message_id]);
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await row.hover();
    await row.getByRole("button", {name: "Message actions"}).click();
    const menu = page.getByRole("menu", {name: "Message actions"});
    // The user's own view marks the message as read too.
    const item = menu.getByRole("menuitem", {name: /^Read by \d+ of \d+$/});
    await item.click();

    const list = page.getByRole("dialog", {name: /^Read by \d+ of \d+$/});
    const reader = list.getByRole("button", {name: hamlet.full_name});
    await expect(reader).toBeVisible();
    // Beside the menu's item, on whichever side has room.
    const item_box = (await item.boundingBox())!;
    const list_box = (await list.boundingBox())!;
    expect(
        list_box.x >= item_box.x + item_box.width || list_box.x + list_box.width <= item_box.x,
    ).toBe(true);

    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(item).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await reader.click();
    await expect(menu).toHaveCount(0);
    const card = page.getByRole("dialog", {name: hamlet.full_name});
    await expect(card).toBeVisible();
    await expect(card.getByRole("menuitem", {name: "Send direct message"})).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(card).toHaveCount(0);

    // A press outside closes both the names and the menu.
    await row.hover();
    await row.getByRole("button", {name: "Message actions"}).click();
    await item.click();
    await expect(list).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(list).toHaveCount(0);
    await expect(menu).toHaveCount(0);
});

test("Shift+V toggles who has read the selected message", async ({page, me, othello}) => {
    const topic = unique_topic("read receipts hotkey");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Read by me.");
    await open_topic(page, me, topic);
    await expect(page.locator(".message-feed .message-row")).toHaveCount(1);
    await page.keyboard.press("Shift+V");
    const menu = page.getByRole("menu", {name: "Message actions"});
    await expect(menu).toBeVisible();
    await expect(page.locator(".readers-popover")).toBeVisible();
    await page.keyboard.press("Shift+V");
    await expect(menu).toHaveCount(0);
    await expect(page.locator(".readers-popover")).toHaveCount(0);
});
