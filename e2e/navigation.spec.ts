import {CHANNEL, expect, test, unique_topic} from "./fixtures.ts";
import {
    get_channel_id,
    get_subscriptions,
    mark_all_as_read,
    send_channel_message,
    send_direct_message,
} from "./zulip_api.ts";

test.use({user_email: "cordelia@zulip.com"});

test("the sidebar lists the subscribed channels", async ({page, me}) => {
    const subscriptions = await get_subscriptions(me);
    await page.goto("/");
    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    const names = sidebar.locator(".channel-row .row-name");
    await expect(names).toHaveCount(subscriptions.length);
    expect((await names.allTextContents()).toSorted()).toEqual(
        subscriptions.map((subscription) => subscription.name).toSorted(),
    );
});

test("channel and topic links navigate and show their messages", async ({page, me, othello}) => {
    const channel_id = await get_channel_id(me, CHANNEL);
    const topic = unique_topic("navigation");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Navigation test message.");

    await page.goto("/#feed");
    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    const feed = page.locator(".message-feed");

    // The combined feed names the channel in its recipient headers.
    // Other tests post to the channel too, so which messages show at
    // the bottom of the shared feed is not known.
    await expect(feed.locator(".recipient-header-channel").first()).toBeVisible();
    await expect(
        feed.locator(".recipient-header-channel:not(:has(.recipient-header-channel-name))"),
    ).toHaveCount(0);

    // The link's name also holds its unread count. As the user's
    // web_channel_default_view says, a click on a channel opens its
    // top topic, unless another test posted to a newer one meanwhile.
    const channel_row = sidebar
        .locator(".channel-row")
        .filter({has: page.locator(".row-name").getByText(CHANNEL, {exact: true})});
    await channel_row.click();
    await expect(page).toHaveURL(new RegExp(`#narrow/channel/${channel_id}-${CHANNEL}/topic/`));

    await sidebar.getByRole("link", {name: topic}).click();
    await expect(page).toHaveURL(
        new RegExp(`#narrow/channel/${channel_id}-${CHANNEL}/topic/e2e\\.20navigation\\.20`),
    );
    await expect(feed).toHaveAttribute("data-narrow-kind", "topic");
    await expect(sidebar.getByRole("link", {name: topic})).toHaveAttribute("aria-current", "page");
    await expect(feed.getByText("Navigation test message.")).toBeVisible();
    const headers = feed.locator(".recipient-header-topic");
    await expect(headers).toHaveCount(1);
    await expect(headers).toHaveText(topic);

    // From one of its topics, the channel leads to its feed.
    await channel_row.click();
    await expect(page).toHaveURL(new RegExp(`#narrow/channel/${channel_id}-${CHANNEL}$`));
    await expect(feed).toHaveAttribute("data-narrow-kind", "channel");
    await expect(feed.locator(".recipient-header-channel").first()).toBeVisible();
    // A channel view's tint names the channel, so its headers show only
    // the topic.
    await expect(feed.locator(".recipient-header-channel-name")).toHaveCount(0);

    await sidebar.getByRole("link", {name: "Combined feed"}).click();
    await expect(page).toHaveURL(/#feed$/);
    await expect(feed).toHaveAttribute("data-narrow-kind", "combined_feed");
});

test("a direct message conversation opens from its hash", async ({page, me, othello}) => {
    const content = `Direct message ${unique_topic("dm")}`;
    // The conversation opens at its first unread message, so older
    // runs' unread messages would hide this one.
    await mark_all_as_read(me);
    await send_direct_message(othello, [me.user_id], content);

    await page.goto(`/#narrow/dm/${othello.user_id}`);
    const feed = page.locator(".message-feed");
    await expect(feed).toHaveAttribute("data-narrow-kind", "dm");
    await expect(feed.getByText(content)).toBeVisible();
    await expect(feed.locator(".recipient-header-dm-label").last()).toHaveText(
        `You and ${othello.full_name}`,
    );
    await expect(feed.locator(".recipient-header-channel")).toHaveCount(0);

    const reply = `Reply ${unique_topic("dm")}`;
    await page.getByRole("textbox", {name: "Message"}).fill(reply);
    await page.getByRole("button", {name: "Send", exact: true}).click();
    await expect(
        feed.locator(".message-row:not(.message-row-local-echo)", {hasText: reply}),
    ).toBeVisible();
});

test("a link that is not valid says so, and an unknown one opens the home view", async ({page}) => {
    await page.goto("/#unknown-view");
    await expect(page.locator(".inbox-view")).toBeVisible();
    await page.goto("/#narrow/unknown/8");
    await expect(page.getByText("Invalid URL")).toBeVisible();
    await page.getByRole("link", {name: "Go to combined feed"}).click();
    await expect(page).toHaveURL(/#feed$/);
    await expect(page.locator(".message-feed")).toHaveAttribute(
        "data-narrow-kind",
        "combined_feed",
    );
});

test("a link to a message opens its topic at that message", async ({page, me, othello}) => {
    const channel_id = await get_channel_id(me, CHANNEL);
    const topic = unique_topic("near");
    const ids: number[] = [];
    for (let index = 1; index <= 20; index += 1) {
        ids.push(
            await send_channel_message(
                othello,
                {channel: CHANNEL, topic},
                `Message ${index}.\n\nSecond line.\n\nThird line.`,
            ),
        );
    }
    const target = ids[2]!;

    await page.goto(
        `/#narrow/channel/${channel_id}-${CHANNEL}/topic/${encodeURIComponent(topic)}/near/${target}`,
    );
    const feed = page.locator(".message-feed");
    await expect(feed).toHaveAttribute("data-narrow-kind", "topic");
    const selected = feed.locator(".message-row-selected");
    await expect(selected).toHaveAttribute("data-message-id", String(target));
    await expect(selected).toBeInViewport();
    await expect(selected).toContainText("Message 3.");
    await expect(feed.getByText("Message 20.")).not.toBeInViewport();

    // The same link goes there again, though the address stays.
    await send_channel_message(othello, {channel: CHANNEL, topic}, `[Back to it](${page.url()})`);
    await page.keyboard.press("End");
    const link = feed.getByRole("link", {name: "Back to it"});
    await expect(link).toBeInViewport();
    await link.click();
    await expect(selected).toHaveAttribute("data-message-id", String(target));
    await expect(selected).toBeInViewport();
    await expect(link).not.toBeInViewport();
});

test("scrolling while a topic opens at a message is not undone", async ({page, me, othello}) => {
    const channel_id = await get_channel_id(me, CHANNEL);
    const topic = unique_topic("scroll");
    const content = Array.from({length: 80}, (_, index) => `Line ${index + 1}.`).join("\n\n");
    await send_channel_message(othello, {channel: CHANNEL, topic}, content);
    // The message is unread, so the topic opens at it.
    await page.goto(`/#narrow/channel/${channel_id}-${CHANNEL}/topic/${encodeURIComponent(topic)}`);
    const feed = page.locator(".message-feed");
    await feed.getByRole("button", {name: "Show more"}).click();
    await feed.locator(".message-feed-list").hover();
    await page.mouse.wheel(0, 1000);
    // The feed would move back to the message within a second.
    await page.evaluate(
        async () =>
            new Promise((resolve) => {
                let frames = 90;
                const next = (): void => {
                    frames -= 1;
                    requestAnimationFrame(frames > 0 ? next : resolve);
                };
                next();
            }),
    );
    await expect(feed.getByText("Line 1.", {exact: true})).not.toBeInViewport();
});
