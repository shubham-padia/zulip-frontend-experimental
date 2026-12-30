import type {Locator} from "@playwright/test";

import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {
    get_message_flags,
    get_raw_content,
    send_channel_message,
    set_right_click_opens_menu,
    update_message_flags,
} from "./zulip_api.ts";

test.use({user_email: "shiva@zulip.com"});

test("reacts to a message from its controls, and removes the reaction", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("react");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "React.");
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await row.hover();
    await row.getByRole("button", {name: "Add emoji reaction (:)"}).click();
    const picker = page.locator(".message-reaction-picker");
    await picker.getByRole("textbox").fill("octopus");
    // A pill ignores presses until the server answers.
    const answered = page.waitForResponse(`**/json/messages/${message_id}/reactions`);
    await picker.getByRole("button", {name: "octopus"}).click();
    await expect(picker).toHaveCount(0);
    await answered;

    const reaction = row.getByRole("group", {name: "Reactions"}).locator(".message-reaction");
    await expect(reaction).toHaveAttribute("aria-pressed", "true");
    await expect(reaction).toHaveAccessibleName(/octopus/);
    await reaction.click();
    await expect(row.locator(".message-reaction")).toHaveCount(0);
});

test("stars and unstars a message", async ({page, me, othello}) => {
    const topic = unique_topic("star");
    // The second message of a run, whose toolbar rises the most.
    await send_channel_message(othello, {channel: CHANNEL, topic}, "First.");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Star.");
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await row.hover();
    await row.getByRole("button", {name: "Star message"}).click();
    await expect(row.getByRole("button", {name: "Unstar message"})).toHaveAttribute(
        "aria-pressed",
        "true",
    );
    await expect.poll(async () => get_message_flags(me, message_id)).toContain("starred");
    // A click where the star was at rest reaches it, although the
    // toolbar rises then.
    await row.locator(".message-control-star").blur();
    await page.mouse.move(0, 0);
    await expect(row.locator(".message-control-menu")).toHaveCSS("opacity", "0");
    const star = (await row.locator(".message-control-star").boundingBox())!;
    await page.mouse.move(star.x + star.width / 2, star.y + star.height / 2);
    await expect(row.locator(".message-control-menu")).toHaveCSS("opacity", "1");
    await page.mouse.down();
    await page.mouse.up();
    await expect.poll(async () => get_message_flags(me, message_id)).not.toContain("starred");
});

test("the place below a star belongs to the next message", async ({page, me, othello}) => {
    const topic = unique_topic("star below");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "First.");
    const starred_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Star.");
    const last_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Last.");
    await update_message_flags(me, [starred_id], "add", "starred");
    await open_topic(page, me, topic);
    const star = page.locator(
        `.message-feed .message-row[data-message-id="${starred_id}"] .message-control-star`,
    );
    const last_row = page.locator(`.message-feed .message-row[data-message-id="${last_id}"]`);
    const star_box = (await star.boundingBox())!;
    const row_box = (await last_row.boundingBox())!;
    // The element at the point, before the pointer raises a toolbar.
    const message_id = await page.evaluate(
        ({x, y}) =>
            document
                .elementFromPoint(x, y)
                ?.closest(".message-row")
                ?.getAttribute("data-message-id"),
        {x: star_box.x + star_box.width / 2, y: row_box.y + 6},
    );
    expect(message_id).toBe(String(last_id));
});

test("reacts with an emoji of the toolbar", async ({page, me, othello}) => {
    const topic = unique_topic("quick reaction");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Nice?");
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await row.hover();
    const emoji = row.locator(".message-control-emoji");
    await expect(emoji).toHaveCount(3);
    await emoji.first().click();
    await expect(row.locator(".message-reaction")).toHaveAttribute("aria-pressed", "true");
    await expect(emoji.first()).toHaveAttribute("aria-pressed", "true");
});

test("keeps a message's menu open by it as the feed scrolls", async ({page, me, othello}) => {
    const topic = unique_topic("menu scroll");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Open.");
    const tall = Array.from({length: 10}, (_, index) => `Line ${index}`).join("\n");
    for (let count = 0; count < 6; count += 1) {
        await send_channel_message(othello, {channel: CHANNEL, topic}, tall);
    }
    // With room for the menu below the message, also after the scroll.
    await page.setViewportSize({width: 1280, height: 1000});
    await open_topic(page, me, topic);
    const feed = page.locator(".message-feed-list");
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await expect(row).toBeVisible();
    // The feed opens at the first unread message, which may be at its
    // very top. From its start, there is room to scroll.
    await page.keyboard.press("Home");
    await expect.poll(async () => feed.evaluate((element) => element.scrollTop)).toBe(0);
    await row.hover();
    await row.getByRole("button", {name: "Message actions"}).click();
    const menu = page.locator(".message-menu");
    await expect(menu).toBeVisible();

    // The feed also scrolls by itself, such as when a message comes.
    const menu_top = (await menu.boundingBox())!.y;
    await feed.evaluate((element) => {
        element.scrollBy(0, 30);
    });
    await expect.poll(async () => (await menu.boundingBox())?.y).toBeLessThan(menu_top - 20);

    // Out of view, the menu has nothing to belong to.
    await feed.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
    });
    await expect(menu).toHaveCount(0);
});

test("edits and deletes the user's own message", async ({page, me}) => {
    const topic = unique_topic("edit");
    const message_id = await send_channel_message(me, {channel: CHANNEL, topic}, "Typo hree.");
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await row.hover();
    await row.getByRole("button", {name: "Edit message (e)"}).click();
    const field = row.getByRole("textbox", {name: "Message"});
    await expect(field).toHaveValue("Typo hree.");
    await field.fill("Typo here.");
    await row.getByRole("button", {name: "Save", exact: true}).click();
    await expect(row.locator(".message-body")).toHaveText("Typo here.");
    await expect(row.locator(".message-edited-notice")).toHaveText("(edited)");
    await expect.poll(async () => get_raw_content(me, message_id)).toBe("Typo here.");

    await row.hover();
    await row.getByRole("button", {name: "Message actions"}).click();
    await page.getByRole("menuitem", {name: "Delete message"}).click();
    await expect(page.getByText("Delete message?")).toBeVisible();
    await page.locator(".message-menu").getByRole("button", {name: "Delete"}).click();
    await expect(row).toHaveCount(0);
});

test("quotes a message into the compose box", async ({page, me, othello}) => {
    const topic = unique_topic("quote");
    const message_id = await send_channel_message(
        othello,
        {channel: CHANNEL, topic},
        "To be **quoted**.",
    );
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await row.hover();
    await row.getByRole("button", {name: "Message actions"}).click();
    await page.getByRole("menuitem", {name: "Quote message"}).click();

    const textarea = page.locator(".compose-textarea");
    await expect(textarea).toBeFocused();
    await expect(textarea).toHaveValue(
        new RegExp(
            String.raw`^@_\*\*${othello.full_name}\|${othello.user_id}\*\* \[said\]\(http://[^)]+/near/${message_id}\):\n` +
                "```quote\nTo be \\*\\*quoted\\*\\*\\.\n```\n\n$",
            "u",
        ),
    );
});

test("quotes the messages that a selection covers", async ({page, me, othello}) => {
    const topic = unique_topic("quote several");
    const ids = [
        await send_channel_message(othello, {channel: CHANNEL, topic}, "First *one*."),
        await send_channel_message(othello, {channel: CHANNEL, topic}, "Second one."),
    ];
    await open_topic(page, me, topic);
    const content = (id: number): Locator =>
        page.locator(`.message-row[data-message-id="${id}"] .message-content`);
    const start = (await content(ids[0]!).boundingBox())!;
    const end = (await content(ids[1]!).boundingBox())!;
    await page.mouse.move(start.x + 2, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(end.x + 40, end.y + end.height / 2, {steps: 5});
    await page.mouse.up();
    // The drag did not open the compose box to reply.
    const textarea = page.locator(".compose-textarea");
    await expect(textarea).toHaveCount(0);

    await page.keyboard.press(">");
    await expect(textarea).toHaveValue(
        /^@_\*\*.*\*\* \[said\]\(.*\) in #\*\*.*\*\*:\n```quote\nFirst \*one\*\.\n```\n\n```quote\nSecond one\.\n```\n\n$/,
    );
});

test("opens the menu with a right-click, with the setting for it", async ({page, me, othello}) => {
    const topic = unique_topic("right-click");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Right-click me.");
    await set_right_click_opens_menu(me, true);
    try {
        await open_topic(page, me, topic);
        const content = page.locator(".message-content", {hasText: "Right-click me."});
        await content.click({button: "right", position: {x: 30, y: 8}});
        const quote = page.getByRole("menuitem", {name: "Quote message"});
        await expect(quote).toBeVisible();
        const message_box = (await content.boundingBox())!;
        // The menu grows into place as it opens.
        await expect
            .poll(async () => {
                const menu_box = (await page.locator(".message-menu").boundingBox())!;
                return Math.abs(menu_box.x - (message_box.x + 30));
            })
            .toBeLessThan(2);
        await page.keyboard.press("Escape");
        await expect(quote).toHaveCount(0);
    } finally {
        await set_right_click_opens_menu(me, false);
    }
});
