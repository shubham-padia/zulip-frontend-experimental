import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {
    archive_channel,
    create_private_channel,
    dev_login,
    get_channel_id,
    get_message_flags,
    remove_subscriber,
    send_channel_message,
} from "./zulip_api.ts";

test.use({user_email: "shiva@zulip.com", viewport: {width: 1440, height: 900}});

test("the topic menu unstars the topic's messages", async ({page, me, othello}) => {
    const topic = unique_topic("unstar topic");
    const first = await send_channel_message(othello, {channel: CHANNEL, topic}, "Star one.");
    const second = await send_channel_message(othello, {channel: CHANNEL, topic}, "Star two.");
    await open_topic(page, me, topic);

    for (const text of ["Star one.", "Star two."]) {
        const row = page.locator(".message-row", {hasText: text});
        await row.hover();
        await row.getByRole("button", {name: "Star message"}).click();
        await expect(row.getByRole("button", {name: "Unstar message"})).toBeVisible();
    }

    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    const topic_row = sidebar.locator(".topic-row", {hasText: topic});
    await topic_row.click({button: "right"});
    const topic_menu = page.getByRole("menu", {name: topic});
    await topic_menu.getByRole("menuitem", {name: "Unstar all messages in topic"}).click();
    const confirm = page.getByRole("group", {name: /^Are you sure you want to unstar/});
    await expect(confirm).toContainText(
        `Are you sure you want to unstar all messages in #${CHANNEL} > ${topic}?`,
    );
    await confirm.getByRole("button", {name: "Confirm"}).click();
    await expect(topic_menu).toBeHidden();

    // The server's event unstars them on screen, and the item goes.
    await expect(page.getByRole("button", {name: "Unstar message"})).toHaveCount(0);
    expect(await get_message_flags(me, first)).not.toContain("starred");
    expect(await get_message_flags(me, second)).not.toContain("starred");
    await topic_row.click({button: "right"});
    await expect(
        topic_menu.getByRole("menuitem", {name: "Mark all messages as unread"}),
    ).toBeVisible();
    await expect(
        topic_menu.getByRole("menuitem", {name: "Unstar all messages in topic"}),
    ).toHaveCount(0);
});

test("the channel menu goes to the channel's feed and settings", async ({page, me}) => {
    const channel_id = await get_channel_id(me, CHANNEL);
    await page.goto("/#inbox");
    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    const channel_item = sidebar.locator(".channel-item", {hasText: CHANNEL});
    const channel_menu = page.getByRole("menu", {name: CHANNEL});

    await channel_item.locator(".channel-row").click({button: "right"});
    await channel_menu.getByRole("menuitem", {name: "Go to channel feed"}).click();
    await expect(channel_menu).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`#narrow/channel/${String(channel_id)}-${CHANNEL}$`));

    await channel_item.locator(".channel-row").click({button: "right"});
    await channel_menu.getByRole("menuitem", {name: "Channel settings"}).click();
    await expect(page).toHaveURL(
        new RegExp(`#channels/${String(channel_id)}/${CHANNEL}/(general|personal)$`),
    );
});

test("the menu of a channel goes when the user loses the channel", async ({page, me}) => {
    const iago = await dev_login("iago@zulip.com");
    const name = unique_topic("lost");
    await page.goto("/#inbox");
    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    await expect(sidebar.locator(".channel-item", {hasText: CHANNEL})).toBeVisible();
    const channel_id = await create_private_channel(iago, name, [me]);
    try {
        const channel_item = sidebar.locator(".channel-item", {hasText: name});
        await channel_item.locator(".channel-row").click();
        await channel_item.hover();
        await channel_item.getByRole("button", {name: "Channel actions"}).click();
        const channel_menu = page.getByRole("menu", {name});
        await expect(channel_menu).toBeVisible();

        await remove_subscriber(iago, name, me);
        await expect(channel_menu).toBeHidden();
        await expect(channel_item).toHaveCount(0);
        await expect(page.getByText("This channel doesn't exist")).toBeVisible();
    } finally {
        await archive_channel(iago, channel_id);
    }
});

test("a menu goes with its row as the sidebar scrolls", async ({page, me, othello}) => {
    const topic = unique_topic("menu scroll");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Scroll.");
    // Too low for the sidebar to fit.
    await page.setViewportSize({width: 1440, height: 420});
    await open_topic(page, me, topic);
    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    const topic_row = sidebar.locator(".topic-row", {hasText: topic});
    await topic_row.scrollIntoViewIfNeeded();
    await topic_row.click({button: "right"});
    const topic_menu = page.getByRole("menu", {name: topic});
    await expect(topic_menu).toBeVisible();

    const scroll = async (distance: number): Promise<void> => {
        await topic_row.evaluate((row, distance) => {
            let scroller = row.parentElement;
            while (scroller !== null && scroller.scrollHeight <= scroller.clientHeight + 1) {
                scroller = scroller.parentElement;
            }
            scroller!.scrollBy(0, distance);
        }, distance);
    };
    await scroll(4);
    await expect(topic_menu).toBeVisible();
    await scroll(-2000);
    await scroll(4000);
    await expect(topic_menu).toHaveCount(0);
});
