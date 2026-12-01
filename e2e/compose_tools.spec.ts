import type {Page} from "@playwright/test";

import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {
    type ZulipUser,
    get_raw_content,
    get_topic_message_ids,
    send_channel_message,
} from "./zulip_api.ts";

test.use({user_email: "AARON@zulip.com"});

async function open_compose(page: Page, me: ZulipUser, topic: string): Promise<void> {
    await send_channel_message(me, {channel: CHANNEL, topic}, "Start of the topic.");
    await open_topic(page, me, topic);
    await expect(page.locator(".message-feed").getByText("Start of the topic.")).toBeVisible();
    await page.getByRole("button", {name: `Message #${CHANNEL} > ${topic}`}).click();
}

test("links pasted URLs and adds call links", async ({page, me, context}) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const topic = unique_topic("tools");
    await open_compose(page, me, topic);
    const textarea = page.getByRole("textbox", {name: "Message"});

    // A URL pasted over selected text links it.
    await textarea.fill("Read the docs");
    await textarea.evaluate((element: HTMLTextAreaElement) => {
        element.setSelectionRange(9, 13);
    });
    await page.evaluate(async () => navigator.clipboard.writeText("https://zulip.com/help"));
    await textarea.press("ControlOrMeta+v");
    await expect(textarea).toHaveValue("Read the [docs](https://zulip.com/help)");

    await page.getByRole("button", {name: "Add video call"}).click();
    await expect(textarea).toHaveValue(
        /\n\[Join video call\.\]\(https:\/\/meet\.jit\.si\/\d{15}#config\.startWithVideoMuted=false\)\n$/,
    );
});

test("adds polls, which must be the whole message", async ({page, me}) => {
    const topic = unique_topic("poll");
    await open_compose(page, me, topic);
    const textarea = page.getByRole("textbox", {name: "Message"});
    await textarea.fill("Hello");
    const add_poll = page.getByRole("button", {name: "Add poll"});
    await expect(add_poll).toHaveAttribute("aria-disabled", "true");
    await textarea.fill("");
    await add_poll.click();
    const dialog = page.getByRole("dialog", {name: "Create a poll"});
    await dialog.getByLabel("Question").fill("Lunch?");
    await dialog.getByRole("textbox", {name: "Option"}).nth(0).fill("Pizza");
    await dialog.getByRole("textbox", {name: "Option"}).nth(1).fill("Tacos");
    await dialog.getByRole("button", {name: "Add poll"}).click();
    await expect(dialog).toBeHidden();
    await expect(textarea).toHaveValue("/poll Lunch?\nPizza\nTacos ");
    await page.getByRole("button", {name: "Send", exact: true}).click();
    await expect
        .poll(async () => {
            const ids = await get_topic_message_ids(me, {channel: CHANNEL, topic});
            return ids.length < 2 ? undefined : get_raw_content(me, ids.at(-1)!);
        })
        .toBe("/poll Lunch?\nPizza\nTacos");
});
