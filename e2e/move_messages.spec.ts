import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {
    get_channel_id,
    get_subscriptions,
    get_topic_message_ids,
    move_messages,
    send_channel_message,
} from "./zulip_api.ts";

// Desdemona is an owner, who may move messages between topics and
// channels without a time limit. The tests move only topics of their
// own.
test.use({user_email: "desdemona@zulip.com", viewport: {width: 1440, height: 900}});

test("moves a topic to another channel from its menu", async ({page, me, othello}) => {
    const other = (await get_subscriptions(me))
        .map((subscription) => subscription.name)
        .filter((name) => name !== CHANNEL)
        .toSorted()[0]!;
    const topic = unique_topic("to channel");
    const message_id = await send_channel_message(
        othello,
        {channel: CHANNEL, topic},
        "Wrong place.",
    );
    await open_topic(page, me, topic);
    const header = page.locator(".message-feed .recipient-header").first();
    await header.getByRole("button", {name: "Topic actions"}).click();
    await page.getByRole("menu", {name: topic}).getByRole("menuitem", {name: "Move topic"}).click();

    const dialog = page.locator(".message-move-dialog");
    await expect(dialog.locator(".dialog-title")).toHaveText(`Move “${topic}”`);
    // The channels are there at once, near the topic's own, and none is
    // chosen yet.
    const channels = dialog.getByRole("listbox", {name: "New channel"});
    await expect(channels.getByRole("option", {name: "It is here now"})).toBeInViewport({
        ratio: 1,
    });
    await expect(channels.locator("[aria-selected=true]")).toHaveCount(0);
    const filter = dialog.getByRole("combobox", {name: "Filter channels"});
    await filter.fill(other);
    await filter.press("Enter");
    await expect(filter).toHaveValue("");
    await expect(channels.locator("[aria-selected=true]")).toContainText(other);
    await expect(channels.locator("[aria-selected=true]")).toBeInViewport({ratio: 1});
    await expect(dialog.locator(".topic-input")).toBeFocused();
    // A filter that hides the chosen channel does not hide where the
    // messages go.
    await filter.fill("no such channel");
    await expect(channels.locator("[aria-selected=true]")).toContainText(other);
    await expect(dialog.locator(".message-move-chosen-channel")).toContainText(other);
    // As the web app, a notice goes to the new topic only.
    await expect(
        dialog.getByRole("checkbox", {name: "Send automated notice to new topic"}),
    ).toBeChecked();
    await expect(
        dialog.getByRole("checkbox", {name: "Send automated notice to old topic"}),
    ).not.toBeChecked();
    // Each notice has a line of its own.
    const [old_notice, new_notice] = await Promise.all([
        dialog.getByText("Send automated notice to old topic").boundingBox(),
        dialog.getByText("Send automated notice to new topic").boundingBox(),
    ]);
    expect(new_notice!.x).toBe(old_notice!.x);
    expect(new_notice!.y).toBeGreaterThanOrEqual(old_notice!.y + old_notice!.height);
    await dialog.locator(".dialog-submit").click();
    await expect(dialog).toBeHidden();

    await expect
        .poll(async () => get_topic_message_ids(me, {channel: other, topic}))
        .toContain(message_id);
    expect(await get_topic_message_ids(me, {channel: CHANNEL, topic})).toEqual([]);
    // The view follows the topic to its new channel.
    const other_id = await get_channel_id(me, other);
    await expect(page).toHaveURL(new RegExp(`/channel/${other_id}-`));
    await expect(
        page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`),
    ).toBeVisible();
});

test("splits a topic from a message, and follows the moved messages", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("split");
    const new_topic = `${topic} part two`;
    // One at a time, so that they keep their order.
    const ids = [
        await send_channel_message(othello, {channel: CHANNEL, topic}, "One."),
        await send_channel_message(othello, {channel: CHANNEL, topic}, "Two."),
        await send_channel_message(othello, {channel: CHANNEL, topic}, "Three."),
    ];
    await open_topic(page, me, topic);
    const feed = page.locator(".message-feed");
    const row = (id: number): ReturnType<typeof feed.locator> =>
        feed.locator(`.message-row[data-message-id="${id}"]`);
    await row(ids[1]!).locator(".message-body").click();
    await expect(row(ids[1]!)).toHaveClass(/message-row-selected/);
    // The click also opened the compose box.
    await page.keyboard.press("Escape");
    await page.keyboard.press("m");

    const dialog = page.locator(".message-move-dialog");
    await expect(dialog.locator(".dialog-title")).toHaveText(`Move messages from “${topic}”`);
    // A message in the middle of its topic moves with those after it.
    const select = dialog.getByRole("combobox", {name: "Which messages should be moved?"});
    await expect(select).toHaveValue("change_later");
    await expect(dialog.locator(".message-move-count")).toContainText("2 messages");
    await dialog.locator(".topic-input").fill(new_topic);
    await dialog.locator(".dialog-submit").click();
    await expect(dialog).toBeHidden();

    // The new topic also gets the automated notice, after them.
    await expect
        .poll(async () =>
            (await get_topic_message_ids(me, {channel: CHANNEL, topic: new_topic})).slice(0, 2),
        )
        .toEqual([ids[1], ids[2]]);
    expect(await get_topic_message_ids(me, {channel: CHANNEL, topic})).toEqual([ids[0]]);
    // The view goes to the new topic, with the same message selected,
    // and Back returns to the old one.
    await expect(page).toHaveURL(/part.20two$/);
    await expect(feed.locator(".recipient-header-topic").first()).toHaveText(new_topic);
    await expect(row(ids[2]!)).toBeVisible();
    await expect(row(ids[1]!)).toHaveClass(/message-row-selected/);
    await page.goBack();
    await expect(feed.locator(".message-row")).toHaveCount(1);
    await expect(row(ids[0]!)).toBeVisible();
});

test("renames a topic in place from its header", async ({page, me, othello}) => {
    const topic = unique_topic("rename");
    const new_topic = `${topic} renamed`;
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Name me.");
    await open_topic(page, me, topic);
    const header = page.locator(".message-feed .recipient-header").first();

    // Escape leaves the topic as it was.
    await header.getByRole("button", {name: "Edit topic"}).click();
    const input = header.getByRole("combobox", {name: "New topic"});
    await expect(input).toBeFocused();
    await expect(input).toHaveValue(topic);
    await input.fill("Not this name");
    await input.press("Escape");
    await expect(input).toBeHidden();
    await expect(header.locator(".recipient-header-topic")).toHaveText(topic);

    // Enter renames the whole topic, and the view follows it.
    await header.getByRole("button", {name: "Edit topic"}).click();
    await input.fill(new_topic);
    await input.press("Enter");
    await expect(input).toBeHidden();
    await expect(header.locator(".recipient-header-topic")).toHaveText(new_topic);
    await expect(page).toHaveURL(/renamed$/);
    await expect
        .poll(async () => get_topic_message_ids(me, {channel: CHANNEL, topic: new_topic}))
        .toEqual([message_id]);
});

test("a move by another client updates unread counts live", async ({page, me, othello}) => {
    const topic = unique_topic("unread move");
    const new_topic = `${topic} moved`;
    await page.goto("/#inbox");
    await page.getByRole("textbox", {name: "Filter by name"}).fill(topic);
    // The messages come after the app has loaded, so that other runs
    // on the shared server that mark all of Desdemona's messages as
    // read are unlikely to catch them.
    const first_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "One.");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Two.");
    const old_row = page.locator(".inbox-row", {hasText: topic}).filter({hasNotText: "moved"});
    await expect(old_row.locator(".view-unread-count")).toHaveText("2");

    await move_messages(me, first_id, new_topic);
    const new_row = page.locator(".inbox-row", {hasText: new_topic});
    await expect(new_row.locator(".view-unread-count")).toHaveText("2");
    await expect(old_row).toHaveCount(0);
});
