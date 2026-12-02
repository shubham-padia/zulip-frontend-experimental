import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {
    add_reaction,
    delete_message,
    dev_login,
    edit_message,
    get_message_flags,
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
    // Scroll up, so that the feed no longer follows new messages.
    const scroller = feed.locator(".message-feed-list");
    await scroller.hover();
    await page.mouse.wheel(0, -100_000);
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

    await page.mouse.wheel(0, 100_000);
    await expect(row).toBeInViewport();
    await expect(row).toContainText("A message from Othello.");
    await expect(row.locator(".message-sender-name")).toHaveText(othello.full_name);
    await expect(topic_row.locator(".unread-count")).toHaveText("");
    await expect.poll(async () => get_message_flags(me, message_id)).toContain("read");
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
