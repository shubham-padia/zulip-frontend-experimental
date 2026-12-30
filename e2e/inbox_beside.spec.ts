import {CHANNEL, expect, test, unique_topic} from "./fixtures.ts";
import {get_message_flags, send_channel_message} from "./zulip_api.ts";

test.use({user_email: "shiva@zulip.com", viewport: {width: 1440, height: 900}});

test("Inbox opens conversations beside its list", async ({page, me, othello}) => {
    const first = unique_topic("beside");
    const second = `${first} two`;
    const first_id = await send_channel_message(othello, {channel: CHANNEL, topic: first}, "One.");
    const second_id = await send_channel_message(
        othello,
        {channel: CHANNEL, topic: second},
        "Two.",
    );
    await page.goto("/#inbox");
    const list = page.getByRole("region", {name: "Inbox"});
    // Named after the conversation that is open, if any.
    const conversation = page.getByRole("region", {name: /^(Conversation$|#)/});
    await expect(conversation).toContainText("No conversation open");
    await list.getByRole("textbox", {name: "Filter by name"}).fill(first);
    const rows = list.locator(".inbox-row");
    await expect(rows).toHaveCount(2);
    // Only on a phone does the filter take the place of the others.
    await expect(list.getByRole("button", {name: "Mark all as read"})).toBeVisible();
    const first_row = rows.filter({hasNotText: second});
    const second_row = rows.filter({hasText: second});

    // Reading a conversation keeps its row, without a count.
    await first_row.locator(".inbox-row-link").click();
    await expect(conversation.locator(".message-row")).toContainText("One.");
    await expect(page).toHaveURL(/#inbox$/);
    await expect(first_row).toHaveClass(/inbox-row-opened/);
    await expect(first_row.locator(".view-unread-count")).toHaveCount(0);
    await expect.poll(async () => get_message_flags(me, first_id)).toContain("read");
    await expect(second_row.locator(".view-unread-count")).toHaveText("1");
    expect(await get_message_flags(me, second_id)).not.toContain("read");

    // Escape goes back to the row, and the keys only move the focus.
    await page.keyboard.press("Escape");
    await expect(first_row.locator(".inbox-row-link")).toBeFocused();
    await page.keyboard.press("k");
    await expect(second_row.locator(".inbox-row-link")).toBeFocused();
    expect(await get_message_flags(me, second_id)).not.toContain("read");
    await page.keyboard.press("Enter");
    await expect(conversation.locator(".message-row")).toContainText("Two.");

    // A message being written stays when the window gets narrower,
    // where the conversation shows whole.
    await page.keyboard.press("r");
    const box = page.locator(".compose-textarea");
    await box.fill("Half a thought");
    await page.setViewportSize({width: 1000, height: 900});
    await expect(list).toHaveCount(0);
    await expect(page.locator(".inbox-row").first()).toBeHidden();
    await expect(page.locator(".message-feed .message-row")).toContainText("Two.");
    await expect(box).toHaveValue("Half a thought");
    await page.setViewportSize({width: 1440, height: 900});
    await expect(second_row).toHaveClass(/inbox-row-open/);
    await expect(box).toHaveValue("Half a thought");
    await box.fill("");
    await page.keyboard.press("Escape");

    // The Inbox's own link closes it, and leaving the Inbox lets the
    // read conversations go.
    await page.locator(".left-sidebar a[href$='#inbox']").click();
    await expect(conversation).toContainText("No conversation open");
    await expect(rows).toHaveCount(2);
    const hint = conversation.getByText("Click one to read it here.");
    await expect(hint).toBeVisible();
    await page.goto("/#recent");
    await expect(page.getByRole("table", {name: "Recent conversations"})).toBeVisible();
    await page.goto("/#inbox");
    await expect(list.locator(".centered-page-title")).toHaveText(
        "No conversations match your filters.",
    );
    // There is none to click.
    await expect(conversation).toContainText("No conversation open");
    await expect(hint).toBeHidden();
});
