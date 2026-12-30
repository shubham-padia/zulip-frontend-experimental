import {CHANNEL, expect, test, unique_topic} from "./fixtures.ts";
import {
    dev_login_cookies,
    get_message_flags,
    get_topic_message_ids,
    send_channel_message,
    send_direct_message,
} from "./zulip_api.ts";

test.use({user_email: "shiva@zulip.com"});

test("Inbox lists unread topics live, filters, folds and opens them", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("inbox");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "One.");
    await page.goto("/#inbox");
    await expect(page.getByRole("heading", {level: 1})).toHaveText("Inbox");
    await expect(page).toHaveTitle(/Inbox - /);

    const search = page.getByRole("textbox", {name: "Filter by name"});
    await search.fill(topic);
    const row = page.locator(".inbox-row", {hasText: topic});
    await expect(row).toHaveCount(1);
    await expect(row.locator(".view-unread-count")).toHaveText("1");

    // A new message updates the count live.
    const second_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Two.");
    await expect(row.locator(".view-unread-count")).toHaveText("2");

    // Folding the channel hides its rows, and stays after a reload.
    const toggle = page
        .locator(".inbox-channel-group .inbox-group-toggle")
        .filter({hasText: CHANNEL});
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(row).toBeHidden();
    await page.reload();
    await expect(page.getByRole("heading", {level: 1})).toHaveText("Inbox");
    // Filter first: the channel has many other e2e topics, and with
    // all of them shown, every step waits on rendering them.
    await search.fill(topic);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");

    // The keyboard moves from the search box to the row that was used
    // last, and Enter opens the topic.
    await search.focus();
    await search.press("ArrowDown");
    await expect(toggle).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(row.locator(".inbox-row-link")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator(".narrow-title-topic")).toHaveText(topic);

    // Back in the inbox, the count marks the topic as read.
    await page.goto("/#inbox");
    await search.fill(topic);
    await expect(row).toHaveCount(1);
    await row.locator(".view-unread-count").click();
    await expect(row).toHaveCount(0);
    await expect(page.locator(".centered-page-title")).toHaveText(
        "No conversations match your filters.",
    );
    // The row goes before the server has marked the messages.
    await expect.poll(async () => get_message_flags(me, second_id)).toContain("read");
});

test("Inbox marks all messages as read", async ({page, new_user, othello}) => {
    const message_id = await send_direct_message(othello, [new_user.user_id], "Welcome.");
    await page.context().addCookies(await dev_login_cookies(new_user.email));
    // A new user starts in the conversation with the welcome bot.
    await page.goto("/");
    await expect(page.getByRole("heading", {level: 1})).toHaveText("Welcome Bot");
    await page.getByRole("link", {name: /^Inbox/}).click();
    await expect(page.locator(".inbox-row", {hasText: "Othello"})).toHaveCount(1);
    const button = page.getByRole("button", {name: "Mark all as read"});
    await button.click();
    const dialog = page.getByRole("dialog", {name: "Choose messages to mark as read"});
    await dialog.getByRole("combobox").selectOption("All messages");
    await dialog.getByRole("button", {name: "Confirm"}).click();
    await expect(page.locator(".inbox-row")).toHaveCount(0);
    await expect(button).toHaveAttribute("aria-disabled", "true");
    await expect(button).toBeFocused();
    await expect.poll(async () => get_message_flags(new_user, message_id)).toContain("read");
});

test("Recent conversations lists conversations live, filters and opens them", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("recent");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Hello.");
    await page.goto("/#recent");
    await expect(page.locator(".narrow-title-name")).toHaveText("Recent conversations");

    const row = page.locator(".recent-row", {hasText: topic});
    await expect(row).toHaveCount(1);
    await expect(row).toHaveClass(/recent-row-unread/);
    await expect(row.locator(".recent-cell-channel .recent-channel-name")).toHaveText(CHANNEL);

    // A message to a new topic appears live, above the older topic.
    const new_topic = unique_topic("recent live");
    const new_id = await send_channel_message(
        othello,
        {channel: CHANNEL, topic: new_topic},
        "New.",
    );
    // Other tests post on the same server, so this checks the order of
    // this test's topics rather than which row is first.
    await expect
        .poll(async () => {
            const topics = await page
                .locator(".recent-row[data-topic]")
                .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-topic")));
            const new_index = topics.indexOf(new_topic);
            return new_index !== -1 && new_index < topics.indexOf(topic);
        })
        .toBe(true);

    // Filters: only conversations the user took part in.
    const participated = page.getByRole("button", {name: "Participated"});
    await participated.click();
    await expect(participated).toHaveAttribute("aria-pressed", "true");
    await expect(row).toHaveCount(0);
    await participated.click();
    await expect(row).toHaveCount(1);

    // Search, then the keyboard opens the conversation.
    const search = page.getByRole("textbox", {name: "Filter topics"});
    await search.fill(new_topic);
    await expect(page.locator(".recent-row")).toHaveCount(1);
    await search.press("ArrowDown");
    await expect(page.locator(".recent-row .recent-conversation-link")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator(".narrow-title-topic")).toHaveText(new_topic);
    await expect.poll(async () => get_message_flags(me, new_id)).toContain("read");
});

test("Inbox starts a new conversation from its compose box", async ({page, me}) => {
    await page.goto("/#inbox");
    await expect(page.getByRole("heading", {level: 1})).toHaveText("Inbox");
    await page.locator(".compose-new-conversation-button").click();
    // As in the web app, the channel picker opens by itself.
    const popover = page.getByRole("dialog", {name: "Select a channel"});
    const filter = popover.getByRole("combobox", {name: "Filter channels"});
    await expect(filter).toBeFocused();
    await filter.fill(CHANNEL);
    await popover.getByRole("option", {name: CHANNEL, exact: true}).click();
    const topic = unique_topic("from inbox");
    const topic_input = page.getByRole("combobox", {name: "Topic"});
    await expect(topic_input).toBeFocused();
    await topic_input.fill(topic);
    await page.getByRole("textbox", {name: "Message"}).fill("Sent from the inbox.");
    await page.getByRole("button", {name: "Send", exact: true}).click();
    await expect
        .poll(async () => get_topic_message_ids(me, {channel: CHANNEL, topic}))
        .toHaveLength(1);
    // As Zulip's web_navigate_to_sent_message, on by default, the view
    // moves to the new conversation.
    await expect(page.locator(".narrow-title-topic")).toHaveText(topic);
});

test("Inbox and Recent reply to the focused row's conversation", async ({page, othello}) => {
    const topic = unique_topic("reply target");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Reply here.");
    await page.goto("/#inbox");
    const search = page.getByRole("textbox", {name: "Filter by name"});
    await search.fill(topic);
    const reply_button = page.locator(".compose-reply-button");
    await expect(reply_button).toHaveText("Compose message");

    // The label follows the focus as it moves to the topic's row.
    const row = page.locator(".inbox-row", {hasText: topic});
    await row.locator(".inbox-row-link").focus();
    await expect(reply_button).toHaveText(`Message #${CHANNEL} > ${topic}`);
    await page.keyboard.press("r");
    const topic_input = page.getByRole("combobox", {name: "Topic"});
    await expect(topic_input).toHaveValue(topic);
    await expect(page.getByRole("textbox", {name: "Message"})).toBeFocused();
    await page.keyboard.press("Escape");

    // Recent conversations does the same, and the reply button opens
    // the box to the row it names.
    await page.goto("/#recent");
    await page.getByRole("textbox", {name: "Filter topics"}).fill(topic);
    await page
        .locator(".recent-row", {hasText: topic})
        .locator(".recent-conversation-link")
        .focus();
    await expect(reply_button).toHaveText(`Message #${CHANNEL} > ${topic}`);
    await reply_button.click();
    await expect(topic_input).toHaveValue(topic);
});

test("The reply target follows the focus when its row goes", async ({page, othello}) => {
    const base = unique_topic("follow");
    await send_channel_message(othello, {channel: CHANNEL, topic: `${base} a`}, "One.");
    await send_channel_message(othello, {channel: CHANNEL, topic: `${base} b`}, "Two.");
    await page.goto("/#inbox");
    await page.getByRole("textbox", {name: "Filter by name"}).fill(base);
    const rows = page.locator(".inbox-row");
    await expect(rows).toHaveCount(2);
    const first_topic = await rows.first().locator(".inbox-row-name").textContent();
    const other_topic = first_topic === `${base} a` ? `${base} b` : `${base} a`;

    // Marking the focused topic read removes its row, and the focus,
    // in the same column, and the reply button move to the row that
    // took its place.
    await rows.first().locator(".view-unread-count").click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first().locator(".view-unread-count")).toBeFocused();
    await expect(page.locator(".compose-reply-button")).toHaveText(
        `Message #${CHANNEL} > ${other_topic}`,
    );
});

test("Recent conversations replies to the focused row's sender with Shift+R", async ({
    page,
    othello,
}) => {
    const topic = unique_topic("sender");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Hello.");
    await page.goto("/#recent");
    await page.getByRole("textbox", {name: "Filter topics"}).fill(topic);
    await page
        .locator(".recent-row", {hasText: topic})
        .locator(".recent-conversation-link")
        .focus();
    await page.keyboard.press("Shift+R");
    await expect(page.locator(".pill-name")).toHaveText(["Othello, the Moor of Venice"]);
});

test("Recent conversations keeps the focus when an unread count goes", async ({page, othello}) => {
    const base = unique_topic("count");
    for (const name of ["a", "b", "c"]) {
        await send_channel_message(othello, {channel: CHANNEL, topic: `${base} ${name}`}, "Hi.");
    }
    await page.goto("/#recent");
    await page.getByRole("textbox", {name: "Filter topics"}).fill(base);
    const rows = page.locator(".recent-row");
    await expect(rows).toHaveCount(3);

    // Enter marks a conversation as read and goes on to the next one.
    await rows.nth(0).locator(".view-unread-count").focus();
    await page.keyboard.press("Enter");
    await expect(rows.nth(0).locator(".view-unread-count")).toHaveCount(0);
    await expect(rows.nth(1).locator(".view-unread-count")).toBeFocused();

    // After a click, or in the last row, the focus stays in the row.
    await rows.nth(1).locator(".view-unread-count").click();
    await expect(rows.nth(1).locator(".recent-conversation-link")).toBeFocused();
    await rows.nth(2).locator(".view-unread-count").focus();
    await page.keyboard.press("Enter");
    await expect(rows.nth(2).locator(".recent-conversation-link")).toBeFocused();
});

test("a participant's card in Recent conversations leaves the message being written", async ({
    page,
    othello,
}) => {
    const topic = unique_topic("recent card");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Hello.");
    await page.goto("/#recent");
    const row = page.locator(".recent-row", {hasText: topic});
    await expect(row).toHaveCount(1);
    await page.keyboard.press("c");
    const textarea = page.locator(".compose-textarea");
    await textarea.fill("Not sent yet");
    await row.locator(".recent-avatar-user").click();
    await expect(page.locator(".user-card")).toBeVisible();
    await expect(textarea).toHaveValue("Not sent yet");
});

test("Recent conversations are no wider than their text needs", async ({page, othello}) => {
    const topic = unique_topic("recent width");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Hello.");
    await page.setViewportSize({width: 1900, height: 900});
    await page.goto("/#recent");
    const row = page.locator(".recent-row", {hasText: topic});
    await expect(row).toHaveCount(1);
    const box_of = async (selector: string): Promise<{start: number; end: number}> => {
        const box = await page.locator(selector).first().boundingBox();
        return {start: box?.x ?? 0, end: (box?.x ?? 0) + (box?.width ?? 0)};
    };
    const table = await box_of(".recent-table");
    const view = await box_of(".recent-view");
    expect(table.end - table.start).toBeLessThan(1000);
    expect(Math.abs(table.start - view.start - (view.end - table.end))).toBeLessThan(20);
    // The title and the filters start and end with the rows' text.
    const title = await box_of(".narrow-title-name");
    const icon = await box_of(".recent-row .recent-channel-tile");
    expect(Math.abs(title.start - icon.start)).toBeLessThan(2);
    const filter = await box_of(".recent-view .filter-field");
    expect(table.end - filter.end).toBeCloseTo(16, 0);
});
