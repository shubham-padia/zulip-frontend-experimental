import * as z from "zod/mini";

import {CHANNEL, expect, test, unique_topic} from "./fixtures.ts";
import {get_channel_id, send_channel_message, zulip_server_url} from "./zulip_api.ts";
import type {ZulipUser} from "./zulip_api.ts";

// A fixed time zone, so that the days the test picks are the
// browser's days too.
test.use({
    user_email: "ZOE@zulip.com",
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

test("a date link opens the channel at the day's first message", async ({page, me, othello}) => {
    await send_channel_message(othello, {channel: CHANNEL, topic: unique_topic("date")}, "Hi.");
    const channel_id = await get_channel_id(me, CHANNEL);
    const oldest = await channel_message_at(me, {anchor: "oldest"});
    // The day after the oldest message's day.
    const day = new Date((oldest.timestamp + 24 * 60 * 60) * 1000).toISOString().slice(0, 10);
    const expected = await channel_message_at(me, {anchor: "date", date: `${day}T00:00:00Z`});

    await page.goto(`/#narrow/channel/${channel_id}-${CHANNEL}/date/${day}`);
    const feed = page.locator(".message-feed");
    await expect(feed.locator(".message-row-selected")).toHaveAttribute(
        "data-message-id",
        String(expected.id),
    );
    // A recent day can show as a name, such as "a week ago".
    await expect(page.locator(".search-box-pills .search-pill")).toHaveText([
        `channel:${CHANNEL}`,
        /^date:/,
    ]);
    // As in Zulip, the channel is current in the left sidebar, and
    // the view is titled as a search.
    await expect(page.locator(".channel-item.is-active .channel-row .row-name")).toHaveText(
        CHANNEL,
    );
    await expect(page).toHaveTitle(/^(\(\d+\) )?Search results - /);

    // A date typed in the search bar is a pill too, and opens the
    // same view. The search bar opens empty, as in Zulip.
    await page.goto(`/#narrow/channel/${channel_id}-${CHANNEL}`);
    await expect(feed).toHaveAttribute("data-narrow-kind", "channel");
    const search = page.getByRole("combobox", {name: "Search"});
    await page.keyboard.press("/");
    await expect(search).toBeFocused();
    await search.fill(`channel:${CHANNEL} date:${day}`);
    await search.press("Enter");
    await expect(page).toHaveURL(
        new RegExp(`#narrow/channel/${channel_id}-${CHANNEL}/date/${day}$`),
    );
    await expect(feed.locator(".message-row-selected")).toHaveAttribute(
        "data-message-id",
        String(expected.id),
    );
});

test("the search bar suggests dates", async ({page}) => {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const day = yesterday.toISOString().slice(0, 10);
    const long_day = yesterday.toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
        timeZone: "UTC",
    });
    await page.goto("/#feed");
    const search = page.getByRole("combobox", {name: "Search"});
    await page.getByRole("banner").getByRole("button", {name: "Search", exact: true}).click();
    await search.fill("date:yes");
    const options = page.getByRole("listbox", {name: "Search suggestions"}).getByRole("option");
    // As in the web app, the pill names a default date.
    await expect(options.first()).toHaveText(`date:yesterdayMessages sent around ${long_day}`);
    await options.first().click();
    await expect(page).toHaveURL(new RegExp(`#narrow/date/${day}$`));
    await expect(page.locator(".search-box-pills .search-pill")).toHaveText("date:yesterday");
});
