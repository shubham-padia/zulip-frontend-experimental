import {CHANNEL, expect, test, unique_topic} from "./fixtures.ts";
import {get_channel_id, register_user} from "./zulip_api.ts";

test.use({user_email: "hamlet@zulip.com"});

test("an empty topic offers to start the conversation", async ({page, me}) => {
    const channel_id = await get_channel_id(me, CHANNEL);
    const topic = unique_topic("empty");
    await page.goto(`/#narrow/channel/${channel_id}-${CHANNEL}/topic/${encodeURIComponent(topic)}`);

    const empty = page.locator(".centered-page");
    await expect(empty.locator(".centered-page-title")).toHaveText("There are no messages here.");
    await expect(empty.locator(".centered-page-description")).toHaveText(
        "Why not start the conversation?",
    );
    await empty.getByRole("link", {name: "start the conversation"}).click();
    await expect(page.getByRole("combobox", {name: "Topic"})).toHaveValue(topic);
    await expect(page.getByRole("textbox", {name: "Message"})).toBeFocused();
});

test("an empty search names its stop words and searches public channels", async ({page}) => {
    const word = `nothingmatches${Date.now().toString(36)}`;
    await page.goto(`/#narrow/search/the.20${word}`);

    const empty = page.locator(".centered-page");
    await expect(empty.locator(".centered-page-title")).toHaveText(
        "No search results from your message history.",
    );
    await expect(empty.locator("del")).toHaveText("the");
    await empty.getByRole("link", {name: "Search all public channels"}).click();
    await expect(page).toHaveURL(new RegExp(`#narrow/channels/public/search/the.20${word}$`));
    await expect(empty.locator(".centered-page-title")).toHaveText("No search results.");
});

test("an empty conversation shows the person", async ({page}) => {
    const other = await register_user();
    await page.goto(`/#narrow/dm/${other.user_id}`);
    const card = page.locator(".centered-page");
    await expect(card.locator(".centered-page-title")).toHaveText(other.full_name);
    await card.getByRole("button", {name: "View profile"}).click();
    await expect(page).toHaveURL(new RegExp(`#user/${other.user_id}`));
});

test("an empty search offers to remove its filter", async ({page, me}) => {
    const channel_id = await get_channel_id(me, CHANNEL);
    const word = `nothingmatches${Date.now().toString(36)}`;
    await page.goto(`/#narrow/channel/${channel_id}-${CHANNEL}/search/${word}`);
    const card = page.locator(".centered-page");
    await expect(card.locator(".empty-narrow-term")).toHaveText([`channel:${CHANNEL}`, word]);
    await card.getByRole("link", {name: `Remove “channel: ${CHANNEL}”`}).click();
    await expect(page).toHaveURL(new RegExp(`#narrow/search/${word}$`));
});
