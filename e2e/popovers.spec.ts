import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {send_channel_message} from "./zulip_api.ts";

test.use({user_email: "shiva@zulip.com", viewport: {width: 1440, height: 900}});

test("the user card opens from a message and from the user list", async ({page, me, othello}) => {
    const topic = unique_topic("user card");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Who am I?");
    await open_topic(page, me, topic);

    // By id, since a muted sender's message hides its text.
    const message = page.locator(`.message-row[data-message-id="${String(message_id)}"]`);
    const name = message.locator(".message-sender-name");
    await name.click();
    const card = page.getByRole("dialog", {name: othello.full_name});
    await expect(card).toBeVisible();
    await expect(card.locator(".user-card-role")).toHaveText("Member");
    await expect(card.getByRole("menuitem", {name: "Send direct message"})).toBeFocused();
    // As in Zulip, the first arrow key shows the focus of a menu
    // opened with the mouse, on its first item.
    await page.keyboard.press("ArrowDown");
    await expect(card.getByRole("menuitem", {name: "Send direct message"})).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(card.getByRole("menuitem", {name: "Reply mentioning user"})).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(card).toBeHidden();

    // Muting from the user list's card, and unmuting again.
    const user_list = page.getByRole("complementary", {name: "Users"});
    const row = user_list.locator(
        `.buddy-list-item:has([data-user-id="${String(othello.user_id)}"])`,
    );
    await row.hover();
    await row.getByRole("button", {name: "View user card"}).click();
    await card.getByRole("menuitem", {name: "Mute this user"}).click();
    await card.getByRole("button", {name: "Confirm"}).click();
    await expect(card).toBeHidden();
    await expect(row).toBeHidden();

    await message.locator(".message-avatar").click();
    await card.getByRole("menuitem", {name: "Unmute this user"}).click();
    await expect(row).toBeVisible();
});

test("the channel and topic menus change the user's settings", async ({page, me, othello}) => {
    const topic = unique_topic("topic menu");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Something to follow");
    await open_topic(page, me, topic);

    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    const channel_item = sidebar.locator(".channel-item", {hasText: CHANNEL});
    await channel_item.locator(".channel-row").hover();
    await channel_item.getByRole("button", {name: "Channel actions"}).first().click();
    const channel_menu = page.getByRole("menu", {name: CHANNEL});
    await expect(channel_menu).toBeVisible();
    await channel_menu.getByRole("menuitem", {name: "Pin channel to top"}).click();
    await expect(sidebar.getByRole("heading", {name: "Pinned channels"})).toBeVisible();

    await channel_item.locator(".channel-row").click({button: "right"});
    await channel_menu.getByRole("menuitem", {name: "Unpin channel from top"}).click();
    await expect(sidebar.getByRole("heading", {name: "Pinned channels"})).toBeHidden();

    const topic_row = sidebar.locator(".topic-row", {hasText: topic});
    await topic_row.click({button: "right"});
    const topic_menu = page.getByRole("menu", {name: topic});
    await topic_menu.getByRole("menuitemradio", {name: "Follow"}).click();
    await expect(topic_menu).toBeHidden();
    await topic_row.click({button: "right"});
    await expect(topic_menu.getByRole("menuitemradio", {name: "Follow"})).toHaveAttribute(
        "aria-checked",
        "true",
    );
    await topic_menu.getByRole("menuitemradio", {name: "Default"}).click();
    await topic_row.click({button: "right"});
    await expect(topic_menu.getByRole("menuitemradio", {name: "Default"})).toHaveAttribute(
        "aria-checked",
        "true",
    );
});
