import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {
    get_topic_message_ids,
    send_channel_message,
    send_widget_event,
    send_widget_message,
} from "./zulip_api.ts";

test.use({user_email: "hamlet@zulip.com"});

test("a poll shows votes from the user and from others live", async ({page, me, othello}) => {
    const topic = unique_topic("poll");
    const message_id = await send_channel_message(
        othello,
        {channel: CHANNEL, topic},
        "/poll Lunch?\nPizza\nTacos",
    );
    await open_topic(page, me, topic);

    const poll = page.locator(`.message-row[data-message-id="${message_id}"] .poll-widget`);
    await expect(poll.locator(".widget-title")).toHaveText("Lunch?");
    const pizza = poll.getByRole("button", {name: "0 votes for Pizza"});
    await pizza.click();
    const my_vote = poll.getByRole("button", {name: "1 vote for Pizza"});
    await expect(my_vote).toHaveAttribute("aria-pressed", "true");
    await expect(poll.locator(".poll-voters")).toHaveText(`(${me.full_name})`);

    // Othello's vote arrives as an event.
    await send_widget_event(othello, message_id, {type: "vote", key: "canned,1", vote: 1});
    await expect(poll.getByRole("button", {name: "1 vote for Tacos"})).toHaveAttribute(
        "aria-pressed",
        "false",
    );

    await poll.getByRole("textbox", {name: "New option"}).fill("Soup");
    await poll.getByRole("button", {name: "Add option"}).click();
    await expect(poll.getByRole("button", {name: "0 votes for Soup"})).toBeVisible();
});

test("a todo list checks off tasks through the server", async ({page, me, othello}) => {
    const topic = unique_topic("todo");
    const message_id = await send_channel_message(
        othello,
        {channel: CHANNEL, topic},
        "/todo Chores\nDishes: after lunch\nLaundry",
    );
    await open_topic(page, me, topic);

    const todo = page.locator(`.message-row[data-message-id="${message_id}"] .todo-widget`);
    const dishes = todo.getByRole("checkbox", {name: "Dishes: after lunch"});
    await expect(dishes).not.toBeChecked();
    await dishes.click();
    await expect(dishes).toBeChecked();
    await expect(todo.locator(".todo-task-completed")).toHaveText("Dishes: after lunch");
});

test("a code block's copy button copies its code", async ({page, context, me}) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const topic = unique_topic("code");
    await send_channel_message(me, {channel: CHANNEL, topic}, "```py\nprint('hello')\n```");
    await open_topic(page, me, topic);

    const code = page.locator(".message-feed .codehilite").first();
    await code.hover();
    await code.getByRole("button", {name: "Copy code"}).click();
    await expect(code.getByRole("button", {name: "Copied!"})).toBeVisible();
    expect(await page.evaluate(async () => navigator.clipboard.readText())).toBe(
        "print('hello')\n",
    );
});

// The local echo shows the command as text; the message event brings
// the widget's first submessage.
for (const {name, command, widget} of [
    {name: "a poll", command: "/poll Lunch?\nPizza\nTacos", widget: ".poll-widget"},
    {name: "a todo list", command: "/todo Chores\nDishes\nLaundry", widget: ".todo-widget"},
]) {
    test(`${name} sent from compose shows as a widget without a reload`, async ({page, me}) => {
        const topic = unique_topic("widget");
        await send_channel_message(me, {channel: CHANNEL, topic}, "Start of the topic.");
        await open_topic(page, me, topic);
        await page.getByRole("button", {name: `Message #${CHANNEL} > ${topic}`}).click();
        await page.getByRole("textbox", {name: "Message"}).fill(command);
        await page.getByRole("button", {name: "Send", exact: true}).click();

        await expect
            .poll(async () => get_topic_message_ids(me, {channel: CHANNEL, topic}))
            .toHaveLength(2);
        const [, message_id] = await get_topic_message_ids(me, {channel: CHANNEL, topic});
        const row = page.locator(`.message-row[data-message-id="${message_id}"]`);
        if (widget === ".poll-widget") {
            const poll = row.locator(widget);
            await poll.getByRole("button", {name: "0 votes for Pizza"}).click();
            await expect(poll.getByRole("button", {name: "1 vote for Pizza"})).toHaveAttribute(
                "aria-pressed",
                "true",
            );
        } else {
            const dishes = row.locator(widget).getByRole("checkbox", {name: "Dishes"});
            await dishes.click();
            await expect(dishes).toBeChecked();
        }
    });
}

test("a bot's choices send their reply", async ({page, me, othello}) => {
    const topic = unique_topic("choices");
    await send_widget_message(othello, {channel: CHANNEL, topic}, "Capital of France?", {
        widget_type: "zform",
        extra_data: {
            type: "choices",
            heading: "What is the capital of France?",
            choices: [
                {type: "multiple_choice", short_name: "A", long_name: "Paris", reply: "answer A"},
                {type: "multiple_choice", short_name: "B", long_name: "Rome", reply: "answer B"},
            ],
        },
    });
    await open_topic(page, me, topic);
    const choices = page.locator(".message-feed .choices-widget");
    await expect(choices).toContainText("What is the capital of France?");
    await choices.getByRole("button", {name: "A", exact: true}).click();
    await expect(page.locator(".message-row").last()).toContainText("answer A");
});

test("a code block's buttons are out of the way of a selection", async ({page, me}) => {
    const topic = unique_topic("select code");
    const message_id = await send_channel_message(
        me,
        {channel: CHANNEL, topic},
        "```\nfirst line\n```",
    );
    await open_topic(page, me, topic);

    const code = page.locator(`.message-row[data-message-id="${message_id}"] .codehilite`);
    const copy_button = code.locator(".copy-code-button");
    await code.locator("pre").hover();
    await expect(copy_button).toBeVisible();
    await page.mouse.down();
    await expect(copy_button).toBeHidden();
    await page.mouse.up();
    await expect(copy_button).toBeVisible();

    await copy_button.hover();
    await page.mouse.down();
    await expect(copy_button).toBeVisible();
    await page.mouse.up();
});

test("a long spoiler header wraps its time on a phone", async ({page, me}) => {
    await page.setViewportSize({width: 340, height: 700});
    const topic = unique_topic("spoiler time");
    const message_id = await send_channel_message(
        me,
        {channel: CHANNEL, topic},
        "```spoiler Averylongword<time:2026-12-25T10:00:00Z>\nhidden\n```",
    );
    await open_topic(page, me, topic);

    const header = page.locator(`.message-row[data-message-id="${message_id}"] .spoiler-header`);
    const overflow = await header.evaluate((element) => element.scrollWidth - element.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
});

test("a long status message flows after the sender's whole name", async ({page, me}) => {
    const topic = unique_topic("status");
    const message_id = await send_channel_message(
        me,
        {channel: CHANNEL, topic},
        `/me ${"writes on ".repeat(60)}`,
    );
    await open_topic(page, me, topic);

    const row = page.locator(`.message-row[data-message-id="${message_id}"]`);
    const name = row.locator(".message-sender-name");
    await expect(name).toHaveText(me.full_name);
    expect(
        await name.evaluate((element) => element.scrollWidth - element.clientWidth),
    ).toBeLessThanOrEqual(0);
    // The second line starts under the name.
    const status_left = await row
        .locator(".message-status-text")
        .evaluate((element) => Math.min(...[...element.getClientRects()].map((rect) => rect.left)));
    const name_box = (await name.boundingBox())!;
    expect(Math.abs(status_left - name_box.x)).toBeLessThan(2);
});
