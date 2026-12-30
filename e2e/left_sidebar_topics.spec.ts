import {CHANNEL, expect, test, unique_topic} from "./fixtures.ts";
import {
    archive_channel,
    create_channel,
    get_channel_id,
    mark_all_as_read,
    send_channel_message,
} from "./zulip_api.ts";

// Iago is an administrator, who may archive the test's channel
// afterwards.
test.use({user_email: "iago@zulip.com", viewport: {width: 1440, height: 900}});

test("shows more topics, zooms in to them and filters them", async ({page, me, othello}) => {
    const channel = `e2e topics ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const channel_id = await create_channel(me, channel, [othello]);
    try {
        // Eight topics, "topic 1" the oldest.
        for (let i = 1; i <= 8; i += 1) {
            await send_channel_message(me, {channel, topic: `topic ${i}`}, "Hello.");
        }
        await send_channel_message(othello, {channel, topic: "✔ topic 1"}, "Done.");
        // Topics with unread messages would show beyond the newest six.
        await mark_all_as_read(me);

        await page.goto(`/#narrow/channel/${channel_id}-${encodeURIComponent(channel)}`);
        const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
        const topics = sidebar.locator(".topic-row:not(.left-sidebar-more-row) .topic-name");

        // The six newest topics, then the way to all of them.
        await expect(topics).toHaveText([
            "✔ topic 1",
            "topic 8",
            "topic 7",
            "topic 6",
            "topic 5",
            "topic 4",
        ]);
        await expect(topics.last()).toBeInViewport({ratio: 1});
        await sidebar.getByRole("button", {name: "All topics"}).click();

        // Zoomed in: only the channel, with all its topics, and the
        // topic filter has focus.
        await expect(sidebar.getByRole("button", {name: "Back", exact: true})).toBeVisible();
        await expect(sidebar.locator(".channel-row")).toHaveCount(1);
        await expect(topics).toHaveCount(9);
        const filter = sidebar.getByRole("combobox", {name: "Filter topics"});
        await expect(filter).toBeFocused();

        await filter.fill("topic 3");
        await expect(topics).toHaveText(["topic 3"]);

        // The "is:" filters, as pills.
        await filter.fill("is:");
        await sidebar.getByRole("option", {name: "resolved", exact: true}).click();
        await expect(sidebar.locator(".topic-filter-pill")).toHaveText("resolved");
        await expect(topics).toHaveText(["✔ topic 1"]);

        // A new topic shows up live.
        await page.keyboard.press("Escape");
        await expect(topics).toHaveCount(9);
        await send_channel_message(othello, {channel, topic: "topic 9"}, "Late.");
        await expect(topics.first()).toHaveText("topic 9");
        await expect(topics).toHaveCount(10);

        // Another topic of the channel stays zoomed in.
        await topics.filter({hasText: "topic 2"}).click();
        await expect(page).toHaveURL(/\/topic\/topic\.202\/with\/\d+$/u);
        await expect(sidebar.getByRole("button", {name: "Back", exact: true})).toBeVisible();

        await sidebar.getByRole("button", {name: "Back", exact: true}).click();
        await expect(sidebar.getByRole("button", {name: "Back", exact: true})).toBeHidden();
        await expect(sidebar.getByRole("button", {name: "All topics"})).toBeVisible();

        // Q focuses the left sidebar's filter.
        await page.keyboard.press("q");
        await expect(sidebar.getByRole("textbox", {name: "Filter left sidebar"})).toBeFocused();
    } finally {
        await archive_channel(me, channel_id);
    }
});

test("the filter's arrow keys and Enter go to a channel", async ({page, me}) => {
    const channel_id = await get_channel_id(me, CHANNEL);
    await page.goto("/#feed");
    const filter = page.getByRole("textbox", {name: "Filter left sidebar"});
    await expect(page.locator(".message-feed .message-row").first()).toBeVisible();
    await page.keyboard.press("q");
    await expect(filter).toBeFocused();
    await filter.fill(CHANNEL);
    const row = page.locator(`.channel-row[data-channel-id="${channel_id}"]`);
    await expect(row).toHaveAttribute("data-row-cursor");
    await filter.press("ArrowUp");
    await expect(row).not.toHaveAttribute("data-row-cursor");
    await filter.press("ArrowDown");
    await filter.press("Enter");
    await expect(page).toHaveURL(new RegExp(`#narrow/channel/${channel_id}-${CHANNEL}`));
    await expect(filter).toHaveValue("");
});

test("the filter searches the topics of every channel", async ({page, me}) => {
    const topic = unique_topic("sidebar search");
    await send_channel_message(me, {channel: CHANNEL, topic}, "Hello.");
    await page.goto("/#feed");
    await expect(page.locator(".message-feed .message-row").first()).toBeVisible();
    const filter = page.getByRole("textbox", {name: "Filter left sidebar"});
    await filter.fill(topic);
    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    await sidebar.getByRole("button", {name: `Search all topics for ‘${topic}’`}).click();
    await expect(filter).toHaveValue(`topic: ${topic}`);
    await expect(filter).toBeFocused();
    await expect(sidebar.locator(".topic-name")).toHaveText([topic]);
    await filter.press("Enter");
    await expect(page.locator(".narrow-title-topic")).toHaveText(topic);
    await expect(filter).toHaveValue("");
});

test("wraps a long topic name to two lines", async ({page, me}) => {
    const topic = `${unique_topic("long")} with a name that is too long for one line`;
    await send_channel_message(me, {channel: CHANNEL, topic}, "Hello.");
    const channel_id = await get_channel_id(me, CHANNEL);
    await page.goto(`/#narrow/channel/${channel_id}-${CHANNEL}/topic/${encodeURIComponent(topic)}`);

    const name = page.locator(".topic-row .topic-name", {hasText: topic});
    await expect(name).toBeVisible();
    const lines = await name.evaluate(
        (element) => element.clientHeight / Number.parseFloat(getComputedStyle(element).lineHeight),
    );
    expect(Math.round(lines)).toBe(2);
});

test("stays where it was scrolled when the clicked topic moves", async ({page, me, othello}) => {
    await page.setViewportSize({width: 1440, height: 420});
    const channel = `e2e moves ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const channel_id = await create_channel(me, channel, [othello]);
    try {
        for (const topic of ["one", "two", "three"]) {
            await send_channel_message(me, {channel, topic}, "Hello.");
        }
        await page.goto(`/#narrow/channel/${channel_id}-${encodeURIComponent(channel)}`);
        const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
        const topics = sidebar.locator(".topic-row:not(.left-sidebar-more-row) .topic-name");
        await topics.getByText("one", {exact: true}).click();
        await expect(page).toHaveURL(/topic\/one/);
        const scroller = sidebar.locator(".left-sidebar-scroll");
        const scroll_top = async (): Promise<number> => scroller.evaluate((e) => e.scrollTop);
        await expect.poll(scroll_top).toBeGreaterThan(0);
        await scroller.evaluate((element) => {
            element.scrollTop = 0;
        });

        for (const topic of ["one", "two", "one", "three", "one"]) {
            await send_channel_message(othello, {channel, topic}, "More.");
            await expect(topics.first()).toHaveText(topic);
            expect(await scroll_top()).toBe(0);
        }
        await expect(sidebar.locator(".topic-row:focus .topic-name")).toHaveText("one");
    } finally {
        await archive_channel(me, channel_id);
    }
});

test("marks the open topic after it trades places with another", async ({page, me, othello}) => {
    const channel = `e2e trade ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const channel_id = await create_channel(me, channel, [othello]);
    try {
        await send_channel_message(me, {channel, topic: "older"}, "Hello.");
        await send_channel_message(me, {channel, topic: "newer"}, "Hello.");
        await page.goto(
            `/#narrow/channel/${channel_id}-${encodeURIComponent(channel)}/topic/newer`,
        );
        const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
        const names = sidebar.locator(".channel-item-open .topic-name");
        await expect(names).toHaveText(["newer", "older"]);
        const chip = sidebar.locator(".left-sidebar-glide");
        const row = sidebar.locator(".topic-row[aria-current='page']");
        const distance = async (): Promise<number> =>
            Math.abs((await chip.boundingBox())!.y - (await row.boundingBox())!.y);
        await expect.poll(distance).toBeLessThan(2);

        await send_channel_message(othello, {channel, topic: "older"}, "Me again.");
        await expect(names).toHaveText(["older", "newer"]);
        await expect.poll(distance).toBeLessThan(2);
    } finally {
        await archive_channel(me, channel_id);
    }
});
