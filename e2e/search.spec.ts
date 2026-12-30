import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {get_channel_id, send_channel_message, set_navigate_to_sent_message} from "./zulip_api.ts";

test.use({user_email: "hamlet@zulip.com"});

test("a search picked from the suggestions shows highlighted results", async ({
    page,
    me,
    othello,
}) => {
    const channel_id = await get_channel_id(me, CHANNEL);
    // A word no other message has, so that the results are known.
    const word = `zebra${Date.now().toString(36)}`;
    const topic = unique_topic("search");
    await send_channel_message(othello, {channel: CHANNEL, topic}, `Lunch with the ${word} today.`);

    await page.goto("/#feed");
    await expect(page.locator(".message-feed .message-row").first()).toBeVisible();
    const search = page.getByRole("combobox", {name: "Search"});

    await page.keyboard.press("/");
    await expect(search).toBeFocused();
    await search.fill(`channel:${CHANNEL.slice(0, 3)}`);
    const suggestions = page.getByRole("listbox", {name: "Search suggestions"});
    await suggestions.getByRole("option").filter({hasText: CHANNEL}).first().click();
    await expect(page).toHaveURL(new RegExp(`#narrow/channel/${channel_id}-${CHANNEL}$`));
    await expect(search).toBeHidden();

    // The window offers to search in the channel.
    await page.keyboard.press("/");
    await suggestions.getByRole("option").first().click();
    await search.fill(word);
    await search.press("Enter");
    await expect(page).toHaveURL(
        new RegExp(`#narrow/channel/${channel_id}-${CHANNEL}/search/${word}$`),
    );
    await expect(page.locator(".narrow-title-name")).toHaveText("Search results");

    await expect(page.locator(".search-box-pills")).toHaveText(`channel:${CHANNEL}${word}`);

    const feed = page.locator(".message-feed");
    await expect(feed.locator(".message-row")).toHaveCount(1);
    await expect(feed.locator(".message-body .highlight")).toHaveText(word);
    await expect(feed.locator(".recipient-header-topic")).toHaveText(topic);

    // Escape goes back to the channel.
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(new RegExp(`#narrow/channel/${channel_id}-${CHANNEL}$`));
});

test("says when a message sent from a search is outside it", async ({page, me}) => {
    const word = `yak${Date.now().toString(36)}`;
    const topic = unique_topic("search sent");
    await send_channel_message(me, {channel: CHANNEL, topic}, `The ${word} is here.`);
    await set_navigate_to_sent_message(me, false);
    try {
        await page.goto(`/#narrow/search/${word}`);
        await expect(page.locator(".message-feed .message-row")).toHaveCount(1);
        await page.keyboard.press("r");
        await page.getByRole("textbox", {name: "Message"}).fill("Another animal");
        await page.getByRole("button", {name: "Send", exact: true}).click();
        const toast = page.locator(".compose-sent-toast");
        await expect(toast).toContainText(topic);
        await expect(page.locator(".message-feed .message-row")).toHaveCount(1);
        await toast.getByRole("link", {name: "Go to conversation"}).click();
        await expect(page.locator(".narrow-title-topic")).toHaveText(topic);
        await expect(page.locator(".message-feed").getByText("Another animal")).toBeVisible();
    } finally {
        await set_navigate_to_sent_message(me, true);
    }
});

test("the arrow keys go from a search to its results", async ({page, me, othello}) => {
    const word = `arrow${Date.now().toString(36)}`;
    const topic = unique_topic("search arrows");
    for (const text of [`First ${word}`, `Second ${word}`]) {
        await send_channel_message(othello, {channel: CHANNEL, topic}, text);
    }
    await open_topic(page, me, topic);
    await expect(page.locator(".message-row", {hasText: "Second"})).toBeVisible();
    await page.keyboard.press("/");
    await page.keyboard.type(word);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/search/);
    const selected = page.locator(".message-row-selected");
    await expect(selected).toContainText("Second");
    await page.keyboard.press("ArrowUp");
    await expect(selected).toContainText("First");
    // Enter opens the message's conversation, as in Zulip.
    await page.keyboard.press("Enter");
    await expect(page.locator(".narrow-title-topic")).toHaveText(topic);
});

test("a search with no results says so", async ({page}) => {
    await page.goto(`/#narrow/search/nothingmatches${Date.now().toString(36)}`);
    await expect(page.locator(".centered-page")).toContainText(
        "No search results from your message history.",
    );
});

test("the suggestions describe themselves and match names with spaces", async ({
    page,
    me,
    othello,
}) => {
    const channel_id = await get_channel_id(me, CHANNEL);
    const topic = unique_topic("search words");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "A topic with spaces.");

    await page.goto(`/#narrow/channel/${channel_id}-${CHANNEL}`);
    await expect(page.locator(".message-feed .message-row").first()).toBeVisible();
    const search = page.getByRole("combobox", {name: "Search"});
    const options = page.getByRole("listbox", {name: "Search suggestions"}).getByRole("option");

    // The search starts empty, with the current channel first.
    await page.keyboard.press("/");
    await expect(search).toHaveValue("");
    await expect(options.first()).toContainText(CHANNEL);
    await expect(options.filter({hasText: "Channel type"})).toContainText("channels:");
    await expect(options.filter({hasText: "Starred messages"})).toContainText("is:starred");

    // Typing the whole topic, spaces and all, finds it.
    await search.fill(`topic:${topic}`);
    await expect(options.first()).toContainText(topic);
    await options.first().click();
    await expect(page.locator(".narrow-title-topic")).toHaveText(topic);
    await expect(page.locator(".message-feed .message-row")).toHaveCount(1);
});

test("explains every filter in full on a phone", async ({page}) => {
    await page.setViewportSize({width: 390, height: 750});
    await page.goto("/#feed");
    await page.getByRole("button", {name: "Search", exact: true}).click();
    const descriptions = page.locator(".search-suggestions .search-suggestion");
    await expect(descriptions.filter({hasText: "Messages in a specific channel"})).toBeVisible();
    // Those that end in an ellipsis, or past the end of their row.
    const cut = await descriptions.evaluateAll((elements) =>
        elements
            .filter(
                (element) =>
                    element.scrollWidth > element.clientWidth ||
                    element.getBoundingClientRect().right >
                        element.closest(".search-suggestion-row")!.getBoundingClientRect().right,
            )
            .map((element) => element.textContent),
    );
    expect(cut).toEqual([]);
});

test("turning a phone keeps what the user typed in the search", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    await page.goto("/#inbox");
    await page.getByRole("button", {name: "Search", exact: true}).click();
    const input = page.locator(".search-window-input");
    await input.fill("hello wor");
    for (const size of [
        {width: 844, height: 390},
        {width: 390, height: 844},
    ]) {
        await page.setViewportSize(size);
        await expect(input).toBeInViewport({ratio: 1});
        await expect(input).toHaveValue("hello wor");
        await expect(input).toBeFocused();
    }
});
