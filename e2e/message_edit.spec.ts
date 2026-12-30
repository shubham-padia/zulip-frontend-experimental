import type {JSHandle, Locator} from "@playwright/test";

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
    await expect(row.locator(".message-edited-notice")).toHaveText("(edited)");
    await expect
        .poll(async () => get_raw_content(me, message_id))
        .toBe("Hello :octopus: **world**");
});

test("uploads files dropped on or pasted into the edit form", async ({page, me}) => {
    const topic = unique_topic("edit upload");
    const message_id = await send_channel_message(me, {channel: CHANNEL, topic}, "Files:");
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await row.hover();
    await row.getByRole("button", {name: "Edit message (e)"}).click();
    const field = row.getByRole("textbox", {name: "Message"});
    await expect(field).toHaveValue("Files:");
    await field.press("End");
    const uploaded = row.locator(".compose-file-chip:not(:has(.progress-ring))");

    const files = async (name: string): Promise<JSHandle<DataTransfer>> =>
        page.evaluateHandle((filename) => {
            const transfer = new DataTransfer();
            transfer.items.add(new File(["text"], filename, {type: "text/plain"}));
            return transfer;
        }, name);
    await row
        .locator(".message-edit-form")
        .dispatchEvent("drop", {dataTransfer: await files("dropped.txt")});
    await expect(uploaded).toHaveText(["dropped.txt"]);
    const pasted = await files("pasted.txt");
    await field.evaluate((element, clipboard_data) => {
        element.dispatchEvent(
            new ClipboardEvent("paste", {
                bubbles: true,
                cancelable: true,
                clipboardData: clipboard_data,
            }),
        );
    }, pasted);
    await expect(uploaded).toHaveText(["dropped.txt", "pasted.txt"]);

    // As Zulip, files dropped elsewhere in the app go to the open
    // edit form, rather than opening the compose box.
    await page
        .locator(".message-feed")
        .dispatchEvent("drop", {dataTransfer: await files("elsewhere.txt")});
    await expect(uploaded).toHaveText(["dropped.txt", "pasted.txt", "elsewhere.txt"]);
    await expect(page.locator(".compose-box")).toHaveCount(0);

    await row.getByRole("button", {name: "Save", exact: true}).click();
    await expect(row.locator(".message-body a")).toHaveText([
        "dropped.txt",
        "pasted.txt",
        "elsewhere.txt",
    ]);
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
    const field = row.getByRole("textbox", {name: "View original message"});
    await expect(field).toHaveValue("*Mine*");
    await expect(field).toHaveAttribute("readonly", "");
    await expect(row.getByRole("toolbar", {name: "Message formatting"})).toHaveCount(0);
    await row.getByRole("button", {name: "Copy and close"}).click();
    await expect(row.locator(".message-edit-form")).toHaveCount(0);
    expect(await page.evaluate(async () => navigator.clipboard.readText())).toBe("*Mine*");
});

test("shows an edit at once, and opens it again when it fails", async ({page, me}) => {
    const topic = unique_topic("edit echo");
    const message_id = await send_channel_message(me, {channel: CHANNEL, topic}, "Before");
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    const edit_to = async (text: string): Promise<void> => {
        await row.hover();
        await row.getByRole("button", {name: "Edit message (e)"}).click();
        const field = row.getByRole("textbox", {name: "Message"});
        await expect(field).toHaveValue(/./);
        await field.fill(text);
        await row.getByRole("button", {name: "Save", exact: true}).click();
    };

    // The server answers late: the edit shows as saving meanwhile.
    const answer = Promise.withResolvers<undefined>();
    let held = false;
    await page.route(`**/json/messages/${message_id}`, async (route) => {
        if (route.request().method() !== "PATCH") {
            await route.fallback();
            return;
        }
        held = true;
        await answer.promise;
        await route.fallback();
    });
    await edit_to("After *echo*");
    await expect(row.locator(".message-edit-form")).toHaveCount(0);
    await expect(row.locator(".message-body em")).toHaveText("echo");
    await expect(row.locator(".message-edited-notice")).toHaveText("(Saving)");
    await expect.poll(() => held).toBe(true);
    answer.resolve(undefined);
    await expect(row.locator(".message-edited-notice")).toHaveText("(edited)");
    await expect.poll(async () => get_raw_content(me, message_id)).toBe("After *echo*");

    // The server refuses the next edit.
    await page.unroute(`**/json/messages/${message_id}`);
    await page.route(`**/json/messages/${message_id}`, async (route) => {
        if (route.request().method() !== "PATCH") {
            await route.fallback();
            return;
        }
        await route.fulfill({
            status: 400,
            json: {result: "error", msg: "Simulated failure.", code: "BAD_REQUEST"},
        });
    });
    await edit_to("Lost edit");
    const field = row.getByRole("textbox", {name: "Message"});
    await expect(field).toHaveValue("Lost edit");
    await expect(row.locator(".message-edit-error")).toHaveText("Simulated failure.");
    await row.getByRole("button", {name: "Cancel", exact: true}).click();
    await expect(row.locator(".message-body em")).toHaveText("echo");
});

test("several messages are edited at once, each in a field of the user's size", async ({
    page,
    me,
}) => {
    const topic = unique_topic("edits");
    const lines = Array.from({length: 25}, (_, index) => `Line ${index + 1}`).join("\n\n");
    const first_id = await send_channel_message(me, {channel: CHANNEL, topic}, "First");
    const second_id = await send_channel_message(me, {channel: CHANNEL, topic}, lines);
    await open_topic(page, me, topic);
    const row = (message_id: number): Locator =>
        page.locator(`.message-row[data-message-id="${message_id}"]`);
    const edit = async (message_id: number): Promise<Locator> => {
        // Playwright may scroll the feed for the click. The rows ignore
        // the pointer meanwhile, so the button, which reaches over the
        // row above, is gone when the pointer gets there.
        await expect(async () => {
            await row(message_id).hover({timeout: 2000});
            await row(message_id)
                .getByRole("button", {name: "Edit message"})
                .click({timeout: 2000});
        }).toPass({timeout: 15_000});
        const field = row(message_id).locator(".message-edit-textarea");
        await expect(field).toBeFocused();
        return field;
    };
    const first = await edit(first_id);
    await first.fill("First, edited");
    const second = await edit(second_id);
    await expect(second).toHaveValue(/Line 25$/);
    // The form's buttons are in view, above the compose box.
    await expect(row(second_id).locator(".message-edit-save")).toBeInViewport({ratio: 1});
    await expect(first).toHaveValue("First, edited");

    const height = (await first.boundingBox())!.height;
    // The feed may still scroll to the second message's buttons, which
    // takes the field from under the pointer, and a drag selects text.
    const corner = {x: 0, y: 0};
    await expect(async () => {
        await first.hover({timeout: 1000});
        const box = (await first.boundingBox())!;
        corner.x = box.x + box.width - 4;
        corner.y = box.y + box.height - 4;
        const is_at_corner = await first.evaluate(
            (field, {x, y}) => document.elementFromPoint(x, y) === field,
            corner,
        );
        expect(is_at_corner).toBe(true);
    }).toPass({timeout: 10_000});
    await page.mouse.move(corner.x, corner.y);
    await page.mouse.down();
    await page.mouse.move(corner.x, corner.y + 64, {steps: 4});
    await page.mouse.up();
    expect((await first.boundingBox())!.height).toBeGreaterThan(height + 40);
    await first.press("End");
    await first.pressSequentially(" again");
    // Typing keeps the user's size.
    expect((await first.boundingBox())!.height).toBeGreaterThan(height + 40);

    await row(first_id).locator(".message-edit-save").click();
    await expect(row(first_id)).toContainText("First, edited again");
    await expect(second).toBeVisible();
});
