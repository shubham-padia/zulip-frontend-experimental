import type {Locator} from "@playwright/test";

import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {
    add_reaction,
    delete_message,
    dev_login,
    edit_message,
    get_message_flags,
    mark_all_as_read,
    mark_as_read,
    send_channel_message,
} from "./zulip_api.ts";

test.use({user_email: "ZOE@zulip.com"});

test("a message from another user appears live and is marked as read once seen", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("unread");
    // A message tall enough that the next one starts below the fold.
    const tall_content = Array.from({length: 80}, (_, index) => `Line ${index + 1}`).join("\n\n");
    const tall_id = await send_channel_message(me, {channel: CHANNEL, topic}, tall_content);
    await open_topic(page, me, topic);

    // A message sent through the API stays unread for its sender, so
    // the topic opens at its start.
    const feed = page.locator(".message-feed");
    await expect(feed.getByText("Line 1", {exact: true})).toBeInViewport();
    // The feed condenses a tall message; show all of it.
    await feed
        .locator(`.message-row[data-message-id="${tall_id}"]`)
        .getByRole("button", {name: "Show more"})
        .click();
    // The feed stays where the user is reading, and as it no longer
    // shows its bottom, no longer follows new messages.
    await expect(feed.getByText("Line 1", {exact: true})).toBeInViewport();

    const message_id = await send_channel_message(
        othello,
        {channel: CHANNEL, topic},
        "A message from Othello.",
    );
    const topic_row = page
        .getByRole("navigation", {name: "Channels and topics"})
        .locator(".topic-row", {hasText: topic});
    await expect(topic_row.locator(".unread-count")).toHaveText("1");
    const row = feed.locator(`.message-row[data-message-id="${message_id}"]`);
    await expect(row).not.toBeInViewport();
    expect(await get_message_flags(me, message_id)).not.toContain("read");

    await feed.locator(".message-feed-list").hover();
    // The list repeats its own last scroll while it still measures
    // rows, which can undo a scroll made that soon.
    await expect(async () => {
        await page.mouse.wheel(0, 100_000);
        await expect(row).toBeInViewport({timeout: 1000});
    }).toPass({timeout: 10_000});
    await expect(row).toContainText("A message from Othello.");
    await expect(row.locator(".message-sender-name")).toHaveText(othello.full_name);
    await expect(topic_row.locator(".unread-count")).toHaveText("");
    await expect.poll(async () => get_message_flags(me, message_id)).toContain("read");
});

test("a tag says how many messages are new, also once they are read", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("new messages");
    const read_id = await send_channel_message(me, {channel: CHANNEL, topic}, "An older message.");
    await mark_as_read(me, [read_id]);
    const first_new_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "New.");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Another one.");
    await open_topic(page, me, topic);
    const feed = page.locator(".message-feed");
    const tag = feed.locator(".new-messages-label");
    await expect(tag).toHaveText("2 new");
    const first_new_row = feed.locator(`.message-row[data-message-id="${first_new_id}"]`);
    await expect(feed.locator(".new-messages-tag + .message-row")).toHaveAttribute(
        "data-message-id",
        String(first_new_id),
    );
    await expect(first_new_row).not.toHaveClass(/message-row-unread/);
    await expect(tag).toHaveText("2 new");
    await expect(tag).toBeInViewport();
});

test("edits, reactions and deletes by other users update live", async ({page, me, othello}) => {
    const topic = unique_topic("live");
    const message_id = await send_channel_message(
        othello,
        {channel: CHANNEL, topic},
        "Before the edit.",
    );
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await expect(row).toContainText("Before the edit.");

    await edit_message(othello, message_id, "After the edit.");
    await expect(row).toContainText("After the edit.");
    await expect(row).not.toContainText("Before the edit.");
    await expect(row.locator(".message-edited-notice")).toBeVisible();

    await add_reaction(othello, message_id, "octopus");
    const reaction = row.getByRole("group", {name: "Reactions"}).getByRole("button");
    await expect(reaction).toHaveCount(1);
    await expect(reaction).toHaveAttribute("aria-pressed", "false");
    await expect(reaction.locator(".message-reaction-count")).toHaveText(
        "Othello, the Moor of Venice",
    );
    await expect(reaction).toHaveAccessibleName(/octopus/);

    // Only administrators can delete other users' messages.
    const iago = await dev_login("iago@zulip.com");
    await delete_message(iago, message_id);
    await expect(row).toHaveCount(0);
});

test("a reaction that comes while a topic loads shows once it has", async ({page, me, othello}) => {
    const topic = unique_topic("reaction while loading");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "React.");

    // The server answers before the reaction, and its answer comes
    // after the reaction's event.
    const answered = Promise.withResolvers<undefined>();
    const reacted = Promise.withResolvers<undefined>();
    await page.route("**/json/messages?**", async (route) => {
        const response = await route.fetch();
        answered.resolve(undefined);
        await reacted.promise;
        await route.fulfill({response});
    });
    const reaction_event = page.waitForResponse(
        async (response) =>
            response.url().includes("/json/events?") &&
            (await response.text()).includes('"type":"reaction"'),
    );
    await open_topic(page, me, topic);
    await answered.promise;
    await add_reaction(othello, message_id, "octopus");
    await reaction_event;
    reacted.resolve(undefined);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await expect(row.getByRole("group", {name: "Reactions"}).getByRole("button")).toHaveCount(1);
});

// The row can still move under the pointer while the feed opens.
async function open_message_menu(row: Locator): Promise<void> {
    await expect(async () => {
        await row.hover();
        await row.getByRole("button", {name: "Message actions"}).click({timeout: 1000});
        await expect(row.page().getByRole("menu")).toBeVisible({timeout: 2000});
    }).toPass();
}

test("new messages scroll the feed only while the selected one stays on screen", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("autoscroll");
    const send = async (content: string): Promise<number> =>
        send_channel_message(othello, {channel: CHANNEL, topic}, content);
    for (let index = 1; index <= 15; index += 1) {
        await send(`Before ${index}.\n\nSecond line.`);
    }
    const selected_id = await send("The last one read.");
    await mark_all_as_read(me);
    await open_topic(page, me, topic);
    const feed = page.locator(".message-feed");
    const selected = feed.locator(".message-row-selected");
    await expect(selected).toHaveAttribute("data-message-id", String(selected_id));

    // A menu keeps the feed still.
    await open_message_menu(selected);
    const first_new = await send("While the menu is open.\n\nSecond line.\n\nThird.");
    const new_row = feed.locator(`.message-row[data-message-id="${String(first_new)}"]`);
    await expect(new_row).toBeAttached();
    await page.waitForTimeout(300);
    await expect(new_row).not.toBeInViewport({ratio: 0.9});
    await page.keyboard.press("Escape");
    await page.keyboard.press("End");
    await expect(new_row).toBeInViewport({ratio: 0.9});
    await expect(selected).toHaveAttribute("data-message-id", String(first_new));

    // One message is followed, and many only until the selected one
    // is at the top.
    const followed = await send("Followed.");
    await expect(
        feed.locator(`.message-row[data-message-id="${String(followed)}"]`),
    ).toBeInViewport({ratio: 0.9});
    for (let index = 1; index <= 20; index += 1) {
        await send(`After ${index}.\n\nSecond line.`);
    }
    const last = await send("The very last.");
    await page.waitForTimeout(500);
    await expect(selected).toHaveAttribute("data-message-id", String(first_new));
    await expect(selected).toBeInViewport({ratio: 0.9});
    await expect(
        feed.locator(`.message-row[data-message-id="${String(last)}"]`),
    ).not.toBeInViewport();
});

test("a new message right after a reaction does not move the feed under a menu", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("reaction and message");
    const send = async (content: string): Promise<number> =>
        send_channel_message(othello, {channel: CHANNEL, topic}, content);
    for (let index = 1; index <= 15; index += 1) {
        await send(`Before ${index}.\n\nSecond line.`);
    }
    // The feed is drawn in blocks, cut before each id that 8 divides.
    // The new message has to start one.
    let selected_id = await send("The last one read.");
    while (selected_id % 8 !== 7) {
        selected_id = await send("The last one read.");
    }
    await mark_all_as_read(me);
    await open_topic(page, me, topic);
    const feed = page.locator(".message-feed");
    const selected = feed.locator(".message-row-selected");
    await expect(selected).toHaveAttribute("data-message-id", String(selected_id));
    await open_message_menu(selected);
    // Until the click no longer counts as a move of the user's.
    await page.waitForTimeout(500);

    await add_reaction(othello, selected_id, "tada");
    const new_id = await send("While the menu is open.\n\nSecond line.\n\nThird.");
    const new_row = feed.locator(`.message-row[data-message-id="${String(new_id)}"]`);
    await expect(new_row).toBeAttached();
    await page.waitForTimeout(300);
    await expect(new_row).not.toBeInViewport({ratio: 0.9});
    await expect(selected).toBeInViewport();
});

test("what the user reads stays in place when the line above new messages moves", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("new messages line");
    const send = async (content: string): Promise<number> =>
        send_channel_message(othello, {channel: CHANNEL, topic}, content);
    // Enough that there is room to scroll further up.
    for (let index = 1; index <= 8; index += 1) {
        await send(`Read ${index}.\n\nSecond line.`);
    }
    await mark_all_as_read(me);
    for (let index = 1; index <= 16; index += 1) {
        await send(`Unread ${index}.\n\nSecond line.`);
    }
    await open_topic(page, me, topic);
    const feed = page.locator(".message-feed");
    await expect(feed.getByText("Unread 1.", {exact: true})).toBeInViewport();
    await page.keyboard.press("End");
    await expect(feed.getByText("Unread 16.", {exact: true})).toBeInViewport();
    await expect(async () => {
        await page.keyboard.press("ArrowUp");
        await expect(feed.getByText("Unread 1.", {exact: true})).toBeInViewport({timeout: 200});
    }).toPass();

    const reading = feed.locator(".message-row-selected");
    await expect(reading).toBeInViewport({ratio: 1});
    await page.waitForTimeout(500);
    const before = (await reading.boundingBox())!;
    const received = page.waitForResponse(
        async (response) =>
            response.url().includes("/json/events?") &&
            (await response.text()).includes("Below the screen."),
    );
    await send("Below the screen.");
    await received;
    await page.waitForTimeout(500);
    const after = (await reading.boundingBox())!;
    expect(Math.abs(after.y - before.y)).toBeLessThan(2);
});
