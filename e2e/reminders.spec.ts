import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {delete_reminder, get_reminders, send_channel_message} from "./zulip_api.ts";

test.use({user_email: "polonius@zulip.com", viewport: {width: 1440, height: 900}});

test("schedules a reminder about a message, lists it and deletes it", async ({
    page,
    me,
    othello,
}) => {
    // Start from no reminders, whatever earlier runs left.
    const leftovers = await get_reminders(me);
    for (const reminder of leftovers) {
        await delete_reminder(me, reminder.reminder_id);
    }
    const topic = unique_topic("reminders");
    const message_id = await send_channel_message(
        othello,
        {channel: CHANNEL, topic},
        "Please review the release notes.",
    );
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await row.hover();
    await row.getByRole("button", {name: "Message actions"}).click();
    await page.getByRole("menuitem", {name: "Remind me about this"}).click();

    const note = page.getByRole("textbox", {name: "Note"});
    await expect(note).toBeFocused();
    await note.fill("Check the changelog");
    await page.getByRole("menuitem", {name: /^Tomorrow morning/}).click();

    await expect(page.locator(".hotkey-feedback")).toContainText(
        "Your reminder has been scheduled for",
    );
    await expect
        .poll(async () =>
            (await get_reminders(me)).map((reminder) => reminder.reminder_target_message_id),
        )
        .toEqual([message_id]);
    // The message notes its reminder, live from the event.
    const note_line = row.locator(".message-reminder");
    await expect(note_line).toContainText("Reminder scheduled for");

    await note_line.getByRole("link", {name: "Reminder"}).click();
    await expect(page.locator(".narrow-title-name")).toHaveText("Reminders");
    const card = page.locator(".reminder");
    await expect(card).toHaveCount(1);
    await expect(card.locator(".recipient-header-dm-label")).toHaveText("Notification Bot to you");
    await expect(card.locator(".scheduled-message-content")).toContainText("Check the changelog");
    await expect(card.locator(".scheduled-message-content")).toContainText(
        "Please review the release notes.",
    );

    await card.getByRole("button", {name: "Delete"}).click();
    await expect(card).toHaveCount(0);
    await expect(page.locator(".centered-page-title")).toHaveText("No reminders scheduled.");
    await expect.poll(async () => get_reminders(me)).toEqual([]);
});

test("schedules a reminder at a custom time", async ({page, me, othello}) => {
    const leftovers = await get_reminders(me);
    for (const reminder of leftovers) {
        await delete_reminder(me, reminder.reminder_id);
    }
    const topic = unique_topic("reminder custom");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Later.");
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await row.hover();
    await row.getByRole("button", {name: "Message actions"}).click();
    await page.getByRole("menuitem", {name: "Remind me about this"}).click();
    await page.getByRole("menuitem", {name: "Another day or time"}).click();
    const today = page.getByRole("button", {pressed: true}).and(page.locator("[data-day]"));
    await expect(today).toBeFocused();
    await page.getByRole("button", {name: "Next month"}).click();
    await page.getByRole("button", {name: / 15, /}).click();
    await page.getByRole("textbox", {name: "Time", exact: true}).fill("10:30 am");
    await page.getByRole("button", {name: /^Remind me .+ 15, .*10:30/}).click();
    const now = new Date();
    await expect
        .poll(async () =>
            (await get_reminders(me)).map((reminder) => reminder.scheduled_delivery_timestamp),
        )
        .toEqual([new Date(now.getFullYear(), now.getMonth() + 1, 15, 10, 30).getTime() / 1000]);
    const scheduled = await get_reminders(me);
    for (const reminder of scheduled) {
        await delete_reminder(me, reminder.reminder_id);
    }
});
