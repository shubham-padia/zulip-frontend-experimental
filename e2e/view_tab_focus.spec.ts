import {CHANNEL, expect, test, unique_topic} from "./fixtures.ts";
import {send_channel_message} from "./zulip_api.ts";

test.use({user_email: "prospero@zulip.com"});

test("Tab goes into Inbox and Recent conversations, then moves natively", async ({
    page,
    othello,
}) => {
    await send_channel_message(othello, {channel: CHANNEL, topic: unique_topic("tab")}, "Hi.");

    await page.goto("/#inbox");
    await expect(page.getByRole("heading", {level: 1})).toHaveText("Inbox");
    const inbox = page.locator(".inbox-view");
    const inbox_first_row = inbox.locator("[data-nav-row]").first();
    await expect(inbox_first_row).toBeVisible();
    // With nothing focused, Tab starts at the first row, not at the
    // navbar.
    await page.keyboard.press("Tab");
    await expect(inbox_first_row.locator("[data-nav-col]").first()).toBeFocused();
    // From there, Shift+Tab goes back over the tools to the search box,
    // and the arrow keys go on from where Tab left the focus.
    await page.keyboard.press("Shift+Tab");
    await expect(inbox.getByRole("button", {name: "Mark all as read"})).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    const inbox_search = inbox.getByRole("textbox", {name: "Filter by name"});
    await expect(inbox_search).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(inbox_first_row.locator("[data-nav-col]").first()).toBeFocused();

    await page.goto("/#recent");
    await expect(page.locator(".narrow-title-name")).toHaveText("Recent conversations");
    const recent = page.locator(".recent-view");
    // The view focuses its first row by itself, once it has loaded. A
    // message to another conversation may then come above it.
    const focused_row = recent.locator("[data-nav-row]:focus-within");
    const conversation = focused_row.locator(".recent-conversation-link");
    await expect(conversation).toBeFocused();
    // Tab moves through the row's columns, in their order on the page.
    await page.keyboard.press("Tab");
    await expect(conversation).not.toBeFocused();
    await expect(focused_row.locator(":focus")).toHaveCount(1);
    await page.keyboard.press("Shift+Tab");
    await expect(conversation).toBeFocused();

    // With no rows, the first Tab goes to the search box.
    const recent_search = recent.getByRole("textbox", {name: "Filter topics"});
    await recent_search.fill("no such conversation zzz");
    await expect(recent.locator("[data-nav-row]")).toHaveCount(0);
    await recent_search.blur();
    await page.keyboard.press("Tab");
    await expect(recent_search).toBeFocused();
});
