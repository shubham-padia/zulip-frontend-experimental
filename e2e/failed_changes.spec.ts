import type {Page} from "@playwright/test";

import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {mark_onboarding_step_as_read, send_channel_message} from "./zulip_api.ts";

// Changes show before the server answers, and are undone when it
// refuses them.
test.use({user_email: "desdemona@zulip.com", viewport: {width: 1440, height: 900}});

// Holds the changes to a message until the returned function lets
// the server refuse them.
async function refuse_changes(page: Page, message_id: number): Promise<() => void> {
    const answer = Promise.withResolvers<undefined>();
    await page.route(`**/json/messages/${message_id}`, async (route) => {
        if (route.request().method() === "GET") {
            await route.fallback();
            return;
        }
        await answer.promise;
        await route.fulfill({
            status: 400,
            json: {result: "error", msg: "Simulated failure.", code: "BAD_REQUEST"},
        });
    });
    return () => {
        answer.resolve(undefined);
    };
}

test("a topic that could not be resolved gets its name back", async ({page, me, othello}) => {
    await mark_onboarding_step_as_read(me, "intro_resolve_topic");
    const topic = unique_topic("refuse resolve");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Done?");
    await open_topic(page, me, topic);
    const feed = page.locator(".message-feed");
    const name = feed.locator(".recipient-header-topic");
    await expect(name).toHaveText(topic);
    const refuse = await refuse_changes(page, message_id);
    await feed.getByRole("button", {name: "Mark as resolved"}).click();
    await expect(name).toHaveText(`✔ ${topic}`);
    await expect(page).toHaveURL(/\/topic\/.E2.9C.94.20e2e/);
    await expect(feed.locator(".message-body")).toHaveText("Done?");
    // It cannot be changed again until the server answers.
    await expect(feed.getByRole("button", {name: "Mark as unresolved"})).toBeDisabled();

    refuse();
    await expect(name).toHaveText(topic);
    await expect(page).toHaveURL(/\/topic\/e2e/);
    await expect(feed.locator(".message-body")).toHaveText("Done?");
    await expect(page.locator(".hotkey-feedback")).toHaveText("Could not resolve topic");
});

test("a topic that could not be renamed gets its name back", async ({page, me, othello}) => {
    const topic = unique_topic("refuse rename");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Name me.");
    await open_topic(page, me, topic);
    const feed = page.locator(".message-feed");
    const name = feed.locator(".recipient-header-topic");
    const refuse = await refuse_changes(page, message_id);
    await feed.getByRole("button", {name: "Edit topic"}).click();
    const input = feed.getByRole("combobox", {name: "New topic"});
    await input.fill(`${topic} renamed`);
    await input.press("Enter");
    await expect(input).toBeHidden();
    await expect(name).toHaveText(`${topic} renamed`);

    refuse();
    await expect(page.locator(".hotkey-feedback")).toHaveText("Simulated failure.");
    // With the refused name in the field, to correct it or try again.
    await expect(input).toHaveValue(`${topic} renamed`);
    await feed.getByRole("button", {name: "Cancel"}).click();
    await expect(name).toHaveText(topic);
    await expect(feed.locator(".message-body")).toHaveText("Name me.");
});

test("a message that could not be deleted comes back", async ({page, me, othello}) => {
    const topic = unique_topic("refuse delete");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "One.");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Two.");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Three.");
    await open_topic(page, me, topic);
    const bodies = page.locator(".message-feed .message-body");
    await expect(bodies).toHaveText(["One.", "Two.", "Three."]);
    const refuse = await refuse_changes(page, message_id);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await row.hover();
    await row.getByRole("button", {name: "Message actions"}).click();
    await page.getByRole("menuitem", {name: "Delete message"}).click();
    await page.locator(".message-menu").getByRole("button", {name: "Delete"}).click();
    await expect(bodies).toHaveText(["One.", "Three."]);

    refuse();
    await expect(bodies).toHaveText(["One.", "Two.", "Three."]);
    await expect(page.locator(".hotkey-feedback")).toHaveText("Simulated failure.");
});
