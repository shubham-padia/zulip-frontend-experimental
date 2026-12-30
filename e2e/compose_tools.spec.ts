import type {Page} from "@playwright/test";

import {CHANNEL, expect, open_new_topic, test, unique_topic} from "./fixtures.ts";
import {type ZulipUser, get_raw_content, get_topic_message_ids} from "./zulip_api.ts";

test.use({user_email: "AARON@zulip.com"});

async function open_compose(page: Page, me: ZulipUser, topic: string): Promise<void> {
    await open_new_topic(page, me, topic);
}

test("links a URL pasted over selected text", async ({page, me, context}) => {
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
});

test("adds polls, which must be the whole message", async ({page, me}) => {
    const topic = unique_topic("poll");
    await open_compose(page, me, topic);
    const textarea = page.getByRole("textbox", {name: "Message"});
    await textarea.fill("Hello");
    const add_button = page.getByRole("button", {name: "Add to message"});
    const add_poll = page.getByRole("menuitem", {name: "Add poll"});
    await add_button.click();
    await expect(add_poll).toHaveAttribute("aria-disabled", "true");
    await page.keyboard.press("Escape");
    await expect(add_button).toBeFocused();
    await textarea.fill("");
    await add_button.click();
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

test("moves a poll's options by the dots beside them", async ({page, me}) => {
    await open_compose(page, me, unique_topic("poll"));
    await page.getByRole("button", {name: "Add to message"}).click();
    await page.getByRole("menuitem", {name: "Add poll"}).click();
    const dialog = page.getByRole("dialog", {name: "Create a poll"});
    const options = dialog.getByRole("textbox", {name: "Option"});
    await options.nth(0).fill("Pizza");
    await options.nth(1).fill("Tacos");
    const dots = dialog.locator(".row-move-handle");
    await dialog.getByLabel("Question").hover();
    await expect(dots.nth(0)).toHaveCSS("opacity", "0");
    await options.nth(0).hover();
    await expect(dots.nth(0)).toHaveCSS("opacity", "1");
    await dots.nth(1).focus();
    await expect(dots.nth(1)).toHaveCSS("opacity", "1");

    // Let go in the gap below the second option, where the first one
    // already shows.
    const {x, y} = (await dots.nth(0).boundingBox())!;
    const second = (await options.nth(1).boundingBox())!;
    await page.mouse.move(x + 5, y + 5);
    await page.mouse.down();
    // The browser leaves out the first moves of a drag.
    await expect(async () => {
        await page.mouse.move(x + 5, second.y + second.height - 6, {steps: 5});
        await expect(options.nth(0)).toHaveValue("Tacos", {timeout: 100});
    }).toPass();
    await page.mouse.move(x + 5, second.y + second.height + 3, {steps: 2});
    await page.mouse.up();
    await expect(options.nth(0)).toHaveValue("Tacos");
    await expect(options.nth(1)).toHaveValue("Pizza");
});

test("creates, inserts and deletes a snippet, and goes back to the message", async ({page, me}) => {
    await open_compose(page, me, unique_topic("snippet"));
    const textarea = page.getByRole("textbox", {name: "Message"});
    const title = unique_topic("Greeting");
    await textarea.fill("Good morning!");
    await textarea.press("ControlOrMeta+'");
    const list = page.getByRole("dialog", {name: "Saved snippets"});
    await list.getByRole("button", {name: "Create a new saved snippet"}).click();
    const create_dialog = page.getByRole("dialog", {name: "Create a new saved snippet"});
    await create_dialog.getByLabel("Title").fill(title);
    await create_dialog.getByRole("button", {name: "Save"}).click();
    await expect(create_dialog).toBeHidden();
    await expect(textarea).toBeFocused();

    // From the filter, Enter inserts the first match.
    await textarea.fill("");
    await textarea.press("ControlOrMeta+'");
    await list.getByRole("textbox", {name: "Filter"}).fill(title);
    await expect(list.locator(".saved-snippet-row")).toHaveCount(1);
    await page.keyboard.press("Enter");
    await expect(textarea).toHaveValue("Good morning! ");

    // The row's buttons show while it is pointed at or has the focus.
    await textarea.press("ControlOrMeta+'");
    const row = list.locator(".saved-snippet-row", {hasText: title});
    await row.hover();
    await expect(row.locator(".saved-snippet-buttons")).toHaveCSS("opacity", "1");
    await row.getByRole("button", {name: "Delete snippet"}).click();
    const delete_dialog = page.getByRole("dialog", {name: "Delete saved snippet?"});
    await delete_dialog.getByRole("button", {name: "Confirm"}).click();
    await expect(delete_dialog).toBeHidden();
    await expect(textarea).toBeFocused();
});
