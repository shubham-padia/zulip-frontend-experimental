import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {send_channel_message} from "./zulip_api.ts";

test.use({user_email: "iago@zulip.com", viewport: {width: 1440, height: 900}});

// The dev server's "hamletcharacters" group holds Cordelia and King
// Hamlet. The mention is silent, so that the test notifies no one.
test("shows a group popover's settings link and closes on a second click", async ({page, me}) => {
    const topic = unique_topic("group popover");
    await send_channel_message(me, {channel: CHANNEL, topic}, "@_*hamletcharacters* hello");
    await open_topic(page, me, topic);

    const mention = page.locator(".message-row .user-group-mention.silent", {
        hasText: "hamletcharacters",
    });
    await mention.click();
    const group_popover = page.getByRole("dialog", {name: "hamletcharacters"});
    await expect(group_popover).toBeVisible();
    await expect(group_popover.getByRole("link", {name: "Group settings"})).toHaveAttribute(
        "href",
        /^#groups\/\d+\/hamletcharacters\/general$/,
    );
    // The group is small, so it has no "View all members" link.
    await expect(group_popover.getByRole("link", {name: "View all members"})).toHaveCount(0);

    // A second click on the mention closes the popover.
    await mention.click();
    await expect(group_popover).toBeHidden();
});

test("messages everyone in a group, and mentions it in a reply", async ({page, me}) => {
    const topic = unique_topic("group card");
    await send_channel_message(me, {channel: CHANNEL, topic}, "@_*hamletcharacters* hello");
    await open_topic(page, me, topic);

    const mention = page.locator(".message-row .user-group-mention.silent");
    await mention.click();
    await page.getByRole("menuitem", {name: "Mention here"}).click();
    const message_field = page.getByRole("textbox", {name: "Message", exact: true});
    await expect(message_field).toHaveValue("@*hamletcharacters* ");
    await expect(message_field).toBeFocused();

    await mention.click();
    await page.getByRole("menuitem", {name: "Message all"}).click();
    const recipients = page.locator(".compose-box .pill");
    await expect(recipients).toHaveCount(2);
});
