import * as z from "zod/mini";

import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {get_channel_id, send_channel_message, zulip_server_url} from "./zulip_api.ts";
import type {ZulipUser} from "./zulip_api.ts";

// A fixed time zone, so that the days the test picks are the
// browser's days too.
test.use({
    user_email: "AARON@zulip.com",
    viewport: {width: 1440, height: 900},
    timezoneId: "UTC",
});

// The server's answer for the channel's message at an anchor, as the
// oracle for where the feed opens. "oldest" is message id 0, which
// is no message, so the answer is the first message returned.
async function channel_message_at(
    user: ZulipUser,
    place: {anchor: "oldest"} | {anchor: "date"; date: string},
): Promise<{id: number; timestamp: number}> {
    const url = new URL("/api/v1/messages", zulip_server_url);
    const params = new URLSearchParams({
        num_before: "0",
        num_after: "1",
        include_anchor: "true",
        narrow: JSON.stringify([{operator: "channel", operand: CHANNEL}]),
    });
    params.set("anchor", place.anchor);
    if (place.anchor === "date") {
        params.set("anchor_date", place.date);
    }
    url.search = params.toString();
    const response = await fetch(url, {
        headers: {
            Authorization: `Basic ${Buffer.from(`${user.email}:${user.api_key}`).toString("base64")}`,
        },
    });
    const {messages} = z
        .object({messages: z.array(z.object({id: z.number(), timestamp: z.number()}))})
        .parse(await response.json());
    return messages[0]!;
}

test("global shortcuts go to views, filters and menus", async ({page, me, othello}) => {
    const topic = unique_topic("nav hotkeys");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Navigation hotkeys.");
    await open_topic(page, me, topic);
    await expect(page.locator(".message-feed .message-row")).toHaveCount(1);

    await page.keyboard.press("t");
    await expect(page).toHaveURL(/#recent$/);
    await page.keyboard.press("Shift+I");
    await expect(page).toHaveURL(/#inbox$/);
    await expect(page.locator(".inbox-row").first()).toBeVisible();
    // In the inbox, Shift+I goes to its search.
    await page.keyboard.press("Shift+I");
    await expect(page.locator(".app-main-column .filter-field-input")).toBeFocused();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Shift+P");
    await expect(page).toHaveURL(/#narrow\/is\/dm$/);
    await page.keyboard.press("ControlOrMeta+Shift+Digit2");
    await expect(page).toHaveURL(/#narrow\/is\/mentioned$/);
    await page.keyboard.press("*");
    await expect(page).toHaveURL(/#narrow\/is\/starred$/);

    // Shift+D and Shift+A go through the channels and back.
    const channel_id = await get_channel_id(me, CHANNEL);
    await page.goto(`/#narrow/channel/${channel_id}-${CHANNEL}`);
    await expect(page.locator(".message-feed")).toHaveAttribute("data-narrow-kind", "channel");
    await page.keyboard.press("Shift+D");
    await expect(page).not.toHaveURL(new RegExp(`#narrow/channel/${channel_id}-`));
    await expect(page).toHaveURL(/#narrow\/channel\/\d+/);
    // The view follows the URL when the browser reports the change.
    await expect(page).not.toHaveTitle(new RegExp(CHANNEL));
    await page.keyboard.press("Shift+A");
    await expect(page).toHaveURL(new RegExp(`#narrow/channel/${channel_id}-${CHANNEL}$`));
    // A change of view closes an empty compose box, so it must be
    // over before c opens one below.
    await expect(page).toHaveTitle(new RegExp(CHANNEL));

    // q and w focus the sidebars' filters; Esc leaves them.
    await page.keyboard.press("q");
    await expect(page.locator(".left-sidebar-filter-input")).toBeFocused();
    await page.keyboard.press("Escape");
    await page.keyboard.press("w");
    await expect(page.locator(".user-filter-input")).toBeFocused();
    await page.keyboard.press("Escape");

    // Ctrl+K opens the search bar, even from the compose box.
    await page.keyboard.press("c");
    const textarea = page.locator(".compose-textarea");
    await textarea.focus();
    await expect(textarea).toBeFocused();
    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.locator(".search-window-input")).toBeFocused();
    // Leaving it goes back to the message.
    await page.keyboard.press("Escape");
    await expect(textarea).toBeFocused();
    await page.keyboard.press("Escape");

    // g toggles the gear menu.
    await page.keyboard.press("g");
    const gear_menu = page.locator(".gear-menu");
    await expect(gear_menu).toBeVisible();
    await page.keyboard.press("g");
    await expect(gear_menu).toBeHidden();

    // The shortcuts overlay lists them.
    await page.keyboard.press("?");
    const dialog = page.getByRole("dialog", {name: "Keyboard shortcuts"});
    await expect(dialog.getByText("Cycle between channel views", {exact: true})).toBeVisible();
    await expect(dialog.getByText("Filter users", {exact: true})).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
});

test("the Scroll to popover opens the feed at the oldest message or a date", async ({
    page,
    me,
    othello,
}) => {
    await send_channel_message(othello, {channel: CHANNEL, topic: unique_topic("scroll")}, "Hi.");
    const channel_id = await get_channel_id(me, CHANNEL);
    await page.goto(`/#narrow/channel/${channel_id}-${CHANNEL}`);
    const feed = page.locator(".message-feed");
    const selected = feed.locator(".message-row-selected");
    await expect(selected).toHaveCount(1);

    const oldest = await channel_message_at(me, {anchor: "oldest"});
    // The date is in the header of the day's first message.
    const today = new Date().toISOString().slice(0, 10);
    const first_today = await channel_message_at(me, {anchor: "date", date: today});
    await page.goto(`/#narrow/channel/${channel_id}-${CHANNEL}/near/${first_today.id}`);
    const date_button = feed
        .locator(".recipient-block")
        .filter({has: page.locator(`[data-message-id="${first_today.id}"]`)})
        .locator(".recipient-header-date");
    await expect(date_button).toBeInViewport();
    const popover = page.getByRole("menu", {name: "Scroll to"});
    // Messages that other tests send to the channel can scroll the date
    // out of view, which closes the menu.
    await expect(async () => {
        if (!(await popover.isVisible())) {
            await date_button.click({timeout: 1000});
        }
        await popover.getByRole("menuitem", {name: "Oldest message"}).click({timeout: 1000});
    }).toPass();
    await expect(popover).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/near/${oldest.id}$`));
    await expect(selected).toHaveAttribute("data-message-id", String(oldest.id));

    // The day after the oldest message's day.
    const day = new Date((oldest.timestamp + 24 * 60 * 60) * 1000).toISOString().slice(0, 10);
    const expected = await channel_message_at(me, {anchor: "date", date: day});
    await feed.locator(".recipient-header-date").first().click();
    await popover.getByRole("menuitem", {name: "Custom"}).click();
    // The page with the date's field is a dialog.
    const dialog = page.getByRole("dialog", {name: "Scroll to"});
    const date_input = dialog.getByLabel("Date");
    await expect(date_input).toBeFocused();
    await date_input.fill(day);
    await dialog.getByRole("button", {name: "Go"}).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/near/${expected.id}$`));
    await expect(selected).toHaveAttribute("data-message-id", String(expected.id));
});
