import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {get_channel_id, send_channel_message, set_typing_status} from "./zulip_api.ts";

test.use({user_email: "shiva@zulip.com"});

test("shows who is typing in a topic, live", async ({page, me, othello}) => {
    const topic = unique_topic("typing");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Anyone around?");
    await open_topic(page, me, topic);
    const feed = page.locator(".message-feed");
    await expect(feed.getByText("Anyone around?")).toBeVisible();
    const line = feed.locator(".typing-notifications");
    await expect(line).toHaveText("");

    const stream_id = await get_channel_id(me, CHANNEL);
    await set_typing_status(othello, {stream_id, topic}, "start");
    await expect(line).toHaveText(`${othello.full_name} is typing…`);
    await expect(line).toBeVisible();
    // Another topic's typing does not show here.
    await set_typing_status(othello, {stream_id, topic: `${topic} other`}, "start");
    await set_typing_status(othello, {stream_id, topic}, "stop");
    await expect(line).toHaveText("");
    await expect(line).toBeHidden();
});

test("shows who is typing in a direct message conversation", async ({page, me, othello}) => {
    await page.goto(`/#narrow/dm/${othello.user_id}`);
    const line = page.locator(".message-feed .typing-notifications");
    await expect(line).toBeAttached();
    await set_typing_status(othello, {user_ids: [me.user_id]}, "start");
    await expect(line).toHaveText(`${othello.full_name} is typing…`);
    await set_typing_status(othello, {user_ids: [me.user_id]}, "stop");
    await expect(line).toHaveText("");
});
