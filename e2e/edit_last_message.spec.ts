import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {send_channel_message} from "./zulip_api.ts";

test.use({user_email: "shiva@zulip.com"});

test("← in an empty compose box edits the last message", async ({page, me}) => {
    const topic = unique_topic("edit last");
    await send_channel_message(me, {channel: CHANNEL, topic}, "First");
    const last_id = await send_channel_message(me, {channel: CHANNEL, topic}, "Second");
    await open_topic(page, me, topic);
    const last_row = page.locator(`.message-feed .message-row[data-message-id="${last_id}"]`);
    await expect(last_row).toBeVisible();

    // Text in the compose box: ← moves the cursor.
    await page.keyboard.press("r");
    const compose_field = page.locator(".compose .compose-textarea");
    await expect(compose_field).toBeFocused();
    await compose_field.fill("Draft");
    await compose_field.press("ArrowLeft");
    await expect(page.locator(".message-edit-form")).toHaveCount(0);
    await expect(compose_field).toBeFocused();

    // An empty compose box: ← closes it and edits the last message.
    await compose_field.fill("");
    await compose_field.press("ArrowLeft");
    const edit_field = last_row.getByRole("textbox", {name: "Message"});
    await expect(edit_field).toHaveValue("Second");
    await expect(edit_field).toBeFocused();
    await expect(page.locator(".compose")).not.toHaveClass(/compose-open/);
    await expect(last_row).toHaveClass(/message-row-selected/);
    await edit_field.press("Escape");
    await expect(last_row.locator(".message-edit-form")).toHaveCount(0);

    // Outside a text field, ← edits it too.
    await page.locator("body").press("ArrowLeft");
    await expect(edit_field).toHaveValue("Second");

    // The keyboard shortcuts overlay lists it.
    await edit_field.press("Escape");
    await page.keyboard.press("?");
    await expect(page.getByText("Edit your last message")).toBeVisible();
});
