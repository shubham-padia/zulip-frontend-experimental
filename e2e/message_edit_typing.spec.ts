import {ACCOUNT_STORAGE_KEY} from "../src/storage/account_storage.ts";

import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {edit_message, send_channel_message} from "./zulip_api.ts";

test.use({user_email: "shiva@zulip.com"});

test("shows dots in place of the edited notice while another user edits", async ({
    page,
    me,
    othello,
    browser,
}) => {
    const topic = unique_topic("edit typing");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Draft.");
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await edit_message(othello, message_id, "Draft 2.");
    await expect(row.locator(".message-body")).toHaveText("Draft 2.");
    const notice = row.locator(".message-sender .message-edited-notice");
    await expect(notice).toHaveText("(edited)");
    const dots = row.getByRole("img", {name: "This message is being edited."});
    await expect(dots).toHaveCount(0);

    // Othello edits the message in his own browser.
    const othello_context = await browser.newContext({
        storageState: {
            cookies: [],
            origins: [
                {
                    origin: new URL(page.url()).origin,
                    localStorage: [
                        {
                            name: ACCOUNT_STORAGE_KEY,
                            value: JSON.stringify({email: othello.email, api_key: othello.api_key}),
                        },
                    ],
                },
            ],
        },
    });
    const othello_page = await othello_context.newPage();
    await open_topic(othello_page, othello, topic);
    const othello_row = othello_page.locator(
        `.message-feed .message-row[data-message-id="${message_id}"]`,
    );
    await othello_row.hover();
    await othello_row.getByRole("button", {name: "Edit message (e)"}).click();
    const field = othello_row.getByRole("textbox", {name: "Message"});
    await expect(field).toHaveValue("Draft 2.");
    const started = othello_page.waitForRequest(
        (request) =>
            request.url().endsWith(`/api/v1/messages/${message_id}/typing`) &&
            request.postData() === "op=start",
    );
    await field.pressSequentially(" More");
    await started;

    await expect(dots).toBeVisible();
    await expect(dots.locator(".message-editing-indicator-dot")).toHaveCount(3);
    await expect(row.locator(".message-sender .message-editing-indicator")).toBeVisible();
    await expect(notice).toHaveCount(0);
    // The editor does not see their own dots.
    await expect(othello_row.locator(".message-editing-indicator")).toHaveCount(0);

    // Closing the field stops the dots at once.
    await field.press("Escape");
    await expect(dots).toHaveCount(0);
    await expect(notice).toHaveText("(edited)");
    await othello_context.close();
});
