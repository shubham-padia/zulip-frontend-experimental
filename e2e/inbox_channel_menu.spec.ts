import {CHANNEL, expect, test, unique_topic} from "./fixtures.ts";
import {send_channel_message} from "./zulip_api.ts";

test.use({user_email: "shiva@zulip.com"});

test("An Inbox channel header opens the channel's menu", async ({page, othello}) => {
    const topic = unique_topic("inbox-menu");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Hello.");
    await page.goto("/#inbox");
    await page.getByRole("textbox", {name: "Filter conversations"}).fill(topic);
    await expect(page.locator(".inbox-row", {hasText: topic})).toHaveCount(1);

    const header = page.locator(".inbox-channel-group .inbox-group-header").filter({
        hasText: CHANNEL,
    });
    const button = header.getByRole("button", {name: "Channel actions"});
    await header.hover();
    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");

    // From Inbox, the menu offers both of the channel's views.
    const menu = page.getByRole("menu", {name: CHANNEL});
    await expect(menu.getByRole("menuitem", {name: "Go to channel feed"})).toBeVisible();
    await menu.getByRole("menuitem", {name: "Go to list of topics"}).click();
    await expect(menu).toBeHidden();
    await expect(page).toHaveURL(/#topics\/channel\//);
});
