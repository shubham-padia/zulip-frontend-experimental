import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {send_channel_message} from "./zulip_api.ts";

test.use({user_email: "iago@zulip.com", viewport: {width: 1440, height: 900}});

// The dev server's "hamletcharacters" group holds Cordelia and King
// Hamlet, and anyone may mention it. The mentions are silent, so that
// the test notifies no one.
test("mentions a group and a user, and opens their popovers", async ({page, me, othello}) => {
    const topic = unique_topic("mentions");
    await send_channel_message(me, {channel: CHANNEL, topic}, "Start of the topic.");
    await open_topic(page, me, topic);
    await page.getByRole("button", {name: `Message #${CHANNEL} > ${topic}`}).click();
    const textarea = page.getByRole("textbox", {name: "Message"});
    const listbox = page.getByRole("listbox", {name: "Suggestions"});

    // A group the user may mention is offered next to people.
    await textarea.fill("@hamletchar");
    await expect(listbox.getByRole("option", {name: /hamletcharacters/})).toBeVisible();
    await textarea.fill("@_hamletchar");
    await listbox.getByRole("option", {name: /hamletcharacters/}).click();
    await expect(textarea).toHaveValue("@_*hamletcharacters* ");
    await textarea.fill("@_*hamletcharacters* and @_othel");
    await textarea.press("Enter");
    await expect(textarea).toHaveValue(`@_*hamletcharacters* and @_**${othello.full_name}** `);
    await page.getByRole("button", {name: "Send", exact: true}).click();

    const message = page.locator(".message-row:not(.message-row-local-echo)", {
        hasText: "hamletcharacters and",
    });
    const group_mention = message.locator(".user-group-mention.silent");
    await expect(group_mention).toHaveText("hamletcharacters");
    await group_mention.click();
    const group_popover = page.getByRole("dialog", {name: "hamletcharacters"});
    await expect(group_popover).toBeVisible();
    await expect(group_popover.locator(".user-group-popover-count")).toHaveText("2 members");
    await expect(group_popover.locator(".user-group-popover-member")).toHaveText([
        "Cordelia, Lear's daughter",
        "King Hamlet",
    ]);
    await page.keyboard.press("Escape");
    await expect(group_popover).toBeHidden();

    await message.locator(".user-mention.silent").click();
    const card = page.getByRole("dialog", {name: othello.full_name});
    await expect(card).toBeVisible();
    await expect(card.getByRole("menuitem", {name: "Send direct message"})).toBeVisible();
});
