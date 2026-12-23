import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {get_channel_id, send_channel_message} from "./zulip_api.ts";

test.use({user_email: "shiva@zulip.com"});

test("Y opens a channel's list of topics, which updates live", async ({page, me, othello}) => {
    const topic = unique_topic("topic list");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "One.");
    // Opening the topic itself would mark its message as read.
    const open = unique_topic("open topic");
    await send_channel_message(othello, {channel: CHANNEL, topic: open}, "Zero.");
    await open_topic(page, me, open);
    await expect(page.locator(".narrow-title-topic")).toHaveText(open);

    await page.keyboard.press("y");
    const channel_id = await get_channel_id(me, CHANNEL);
    await expect(page).toHaveURL(new RegExp(`#topics/channel/${channel_id}-${CHANNEL}$`));
    await expect(page.locator(".narrow-title-name")).toHaveText(CHANNEL);

    // In the view, y focuses the search.
    await page.keyboard.press("y");
    const search = page.getByRole("textbox", {name: "Filter topics"});
    await expect(search).toBeFocused();
    await search.fill(topic);
    const row = page.locator(".inbox-row", {hasText: topic});
    await expect(row.locator(".view-unread-count")).toHaveText("1");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Two.");
    await expect(row.locator(".view-unread-count")).toHaveText("2");

    // The list starts right below the title.
    const title_box = await page.locator(".sheet-title").boundingBox();
    const view_box = await page.locator(".view-page").boundingBox();
    expect(view_box!.y).toBeCloseTo(title_box!.y + title_box!.height, 0);

    await search.fill(`${topic} no such topic`);
    await expect(page.getByText("No topics match your filters.")).toBeVisible();

    await page.goto("/#topics/channel/999999");
    await expect(
        page.getByText("This channel doesn't exist, or you are not allowed to view it."),
    ).toBeVisible({timeout: 30_000});
});
