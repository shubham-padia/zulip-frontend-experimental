import {CHANNEL, expect, test, unique_topic} from "./fixtures.ts";
import {get_channel_id} from "./zulip_api.ts";

test.use({user_email: "hamlet@zulip.com"});

test("an empty topic offers to start the conversation", async ({page, me}) => {
    const channel_id = await get_channel_id(me, CHANNEL);
    const topic = unique_topic("empty");
    await page.goto(`/#narrow/channel/${channel_id}-${CHANNEL}/topic/${encodeURIComponent(topic)}`);

    const empty = page.locator(".message-feed-empty");
    await expect(empty.locator(".message-feed-empty-title")).toHaveText(
        "There are no messages here.",
    );
    await expect(empty.locator(".message-feed-empty-description")).toHaveText(
        "Why not start the conversation?",
    );
    await empty.getByRole("button", {name: "start the conversation"}).click();
    await expect(page.getByRole("combobox", {name: "Topic"})).toHaveValue(topic);
    await expect(page.getByRole("textbox", {name: "Message"})).toBeFocused();
});

test("an empty search names its stop words and searches public channels", async ({page}) => {
    const word = `nothingmatches${Date.now().toString(36)}`;
    await page.goto(`/#narrow/search/the.20${word}`);

    const empty = page.locator(".message-feed-empty");
    await expect(empty.locator(".message-feed-empty-title")).toHaveText(
        "No search results from your message history.",
    );
    await expect(empty.locator("del")).toHaveText("the");
    await empty.getByRole("link", {name: "Search all public channels"}).click();
    await expect(page).toHaveURL(new RegExp(`#narrow/channels/public/search/the.20${word}$`));
    await expect(empty.locator(".message-feed-empty-title")).toHaveText("No search results.");
});
