import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {get_raw_content, send_channel_message} from "./zulip_api.ts";

test.use({user_email: "shiva@zulip.com"});

test("edits a message with the compose box's tools", async ({page, me}) => {
    const topic = unique_topic("edit tools");
    const message_id = await send_channel_message(me, {channel: CHANNEL, topic}, "Hello");
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await row.hover();
    await row.getByRole("button", {name: "Edit message (e)"}).click();
    const field = row.getByRole("textbox", {name: "Message"});
    await expect(field).toHaveValue("Hello");

    // The emoji typeahead.
    await field.press("End");
    await field.pressSequentially(" :octop");
    await row.getByRole("option", {name: /octopus/}).click();
    await expect(field).toHaveValue("Hello :octopus: ");

    // Bold with the keyboard shortcut.
    await field.pressSequentially("world");
    await field.evaluate((element: HTMLTextAreaElement) => {
        element.setSelectionRange(element.value.length - 5, element.value.length);
    });
    await field.press("ControlOrMeta+b");
    await expect(field).toHaveValue("Hello :octopus: **world**");

    // The edit time limit counts down.
    await expect(row.locator(".message-edit-timer")).toHaveText(/min to edit/);

    // Preview, as the server renders it.
    await row.getByRole("button", {name: "Preview mode"}).click();
    await expect(row.locator(".message-edit-preview strong")).toHaveText("world");
    await expect(field).toBeHidden();
    await row.getByRole("button", {name: "Preview mode"}).click();
    await expect(field).toBeVisible();

    await row.getByRole("button", {name: "Save", exact: true}).click();
    await expect(row.locator(".message-body strong")).toHaveText("world");
    await expect
        .poll(async () => get_raw_content(me, message_id))
        .toBe("Hello :octopus: **world**");
});

test("copies another user's message source and closes it", async ({page, me, othello}) => {
    const topic = unique_topic("source");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "*Mine*");
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await row.hover();
    await row.getByRole("button", {name: "Message actions"}).click();
    await page.getByRole("menuitem", {name: "View original message"}).click();
    const field = row.getByRole("textbox", {name: "Original message"});
    await expect(field).toHaveValue("*Mine*");
    await expect(field).toHaveAttribute("readonly", "");
    await expect(row.getByRole("toolbar", {name: "Formatting"})).toHaveCount(0);
    await row.getByRole("button", {name: "Copy and close"}).click();
    await expect(row.locator(".message-edit-form")).toHaveCount(0);
    expect(await page.evaluate(async () => navigator.clipboard.readText())).toBe("*Mine*");
});
