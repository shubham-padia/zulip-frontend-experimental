import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {
    delete_scheduled_message,
    get_scheduled_messages,
    send_channel_message,
} from "./zulip_api.ts";

test.use({user_email: "cordelia@zulip.com", viewport: {width: 1440, height: 900}});

test("a message starred in a topic shows in Starred messages", async ({page, me, othello}) => {
    const topic = unique_topic("starred view");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Keep me.");
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await row.hover();
    await row.getByRole("button", {name: "Star message"}).click();
    await expect(row.getByRole("button", {name: "Unstar message"})).toBeVisible();

    await page.goto("/#narrow/is/starred");
    await expect(page.locator(".narrow-title-name")).toHaveText("Starred messages");
    const starred = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await expect(starred).toContainText("Keep me.");

    // Unstarring it there takes it out of the view.
    await starred.hover();
    await starred.getByRole("button", {name: "Unstar message"}).click();
    await expect(starred).toHaveCount(0);
});

test("schedules, edits and deletes a scheduled message", async ({page, me}) => {
    // Start from no scheduled messages, whatever earlier runs left.
    const leftovers = await get_scheduled_messages(me);
    for (const scheduled_message of leftovers) {
        await delete_scheduled_message(me, scheduled_message.scheduled_message_id);
    }
    const topic = unique_topic("schedule");
    await open_topic(page, me, topic);
    await page.locator(".compose-reply-button").click();
    const field = page.getByRole("textbox", {name: "Message"});
    await field.fill("See you tomorrow.");
    await page.locator(".compose-send-options").click();
    await page.getByRole("menuitem", {name: "Schedule message"}).click();
    await page.getByRole("menuitem", {name: /^Tomorrow morning/}).click();

    const waiting = page.locator(".waiting-message");
    await expect(waiting).toContainText("Goes out at 9:00");
    await expect(field).toHaveValue("");
    await expect
        .poll(async () => (await get_scheduled_messages(me)).map((message) => message.content))
        .toEqual(["See you tomorrow."]);

    // The keyboard reaches the card from the box, and stays with them.
    await expect(field).toBeFocused();
    const dismiss = waiting.getByRole("button", {name: "Dismiss"});
    await expect(async () => {
        await page.keyboard.press("Shift+Tab");
        await expect(dismiss).toBeFocused({timeout: 100});
    }).toPass();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    const change = waiting.getByRole("button", {name: "Change"});
    await expect(change).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(change).toBeFocused();
    await change.click();
    await page.getByRole("menuitem", {name: "Another day or time"}).click();
    await page.getByRole("textbox", {name: "Time", exact: true}).fill("10:30 am");
    await page.getByRole("button", {name: /^Send tomorrow, 10:30/}).click();
    await expect(waiting).toContainText("Goes out at 10:30");
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 10, 30);
    await expect
        .poll(async () =>
            (await get_scheduled_messages(me)).map(
                (message) => message.scheduled_delivery_timestamp,
            ),
        )
        .toEqual([tomorrow.getTime() / 1000]);

    const indicator = page.locator(".scheduled-messages-indicator");
    await expect(indicator).toBeHidden();
    await dismiss.click();
    await expect(indicator).toHaveText("You have 1 scheduled message for this conversation.");
    await indicator.getByRole("link").click();
    await expect(page.locator(".narrow-title-name")).toHaveText("Scheduled messages");
    const card = page.locator(".scheduled-message");
    await expect(card).toHaveCount(1);
    await expect(card.locator(".recipient-header-topic")).toHaveText(topic);
    await expect(card.locator(".scheduled-message-content")).toHaveText("See you tomorrow.");

    // Editing opens it in the compose box of its topic.
    await card.locator(".scheduled-message-body").click();
    await expect(page).toHaveURL(/\/topic\//);
    await expect(field).toHaveValue("See you tomorrow.");
    const banner = page.locator(".compose-schedule-banner");
    await expect(banner).toContainText("This message is no longer scheduled to be sent.");
    await field.fill("See you tomorrow at nine.");
    await banner.getByRole("button", {name: /^Schedule for/u}).click();
    await expect(waiting).toContainText("Goes out at 10:30");
    await expect
        .poll(async () => (await get_scheduled_messages(me)).map((message) => message.content))
        .toEqual(["See you tomorrow at nine."]);

    await page.goto("/#scheduled");
    await expect(card.locator(".scheduled-message-content")).toHaveText(
        "See you tomorrow at nine.",
    );
    await card.getByRole("button", {name: "Delete"}).click();
    await expect(card).toHaveCount(0);
    await expect(page.locator(".centered-page-title")).toHaveText("No scheduled messages.");
    await expect.poll(async () => get_scheduled_messages(me)).toEqual([]);
});
