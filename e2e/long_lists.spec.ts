import type {Page} from "@playwright/test";
import * as z from "zod/mini";

import {expect, test} from "./fixtures.ts";
import {get_channel_id} from "./zulip_api.ts";

// Hundreds of conversations, which only the rows near the screen are
// drawn of. They are added to the server's answers, rather than sent.
test.use({user_email: "ZOE@zulip.com"});

const TOPICS_PER_CHANNEL = 300;

const no_messages = {
    result: "success",
    msg: "",
    messages: [],
    found_oldest: true,
    found_newest: true,
    found_anchor: false,
    history_limited: false,
};

// Messages that other tests send would add conversations, by their
// events or once they load.
test.beforeEach(async ({page}) => {
    await page.route("**/json/events?**", () => {
        // Leaves the request without an answer.
    });
    await page.route("**/json/messages?**", async (route) => {
        await route.fulfill({json: no_messages});
    });
});

function topic_name(channel: string, index: number): string {
    return `long list ${channel} ${String(index).padStart(3, "0")}`;
}

// Gives two channels many unread topics each, the lowest number
// newest, and no other unread messages.
async function add_unread_topics(page: Page, channels: Record<string, number>): Promise<void> {
    await page.route("**/json/register", async (route) => {
        const response = await route.fetch();
        const register = z.looseObject({}).parse(await response.json());
        const streams = Object.entries(channels).flatMap(([channel, stream_id], channel_index) =>
            Array.from({length: TOPICS_PER_CHANNEL}, (_, index) => ({
                stream_id,
                topic: topic_name(channel, index),
                unread_message_ids: [100_000_000 + channel_index * 10_000 - index],
            })),
        );
        await route.fulfill({
            response,
            json: {
                ...register,
                unread_msgs: {
                    count: streams.length,
                    streams,
                    pms: [],
                    huddles: [],
                    mentions: [],
                    old_unreads_missing: false,
                },
            },
        });
    });
}

async function focused_name(page: Page): Promise<string> {
    return page.evaluate(() => document.activeElement?.textContent.trim() ?? "");
}

test("Inbox reaches every one of many topics, drawing those near the screen", async ({
    page,
    me,
}) => {
    const channels = {
        Denmark: await get_channel_id(me, "Denmark"),
        Verona: await get_channel_id(me, "Verona"),
    };
    await add_unread_topics(page, channels);
    await page.goto("/#inbox");
    const rows = page.locator(".inbox-row");
    await expect(rows.first()).toContainText(topic_name("Denmark", 0), {timeout: 20_000});
    expect(await rows.count()).toBeLessThan(120);
    const view = page.locator(".inbox-view");
    const height = await view.evaluate((element) => element.scrollHeight);

    // The arrow keys visit the topics in order, also when pressed
    // faster than the page scrolls.
    await page.keyboard.press("ArrowDown");
    expect(await focused_name(page)).toBe(topic_name("Denmark", 0));
    await page.evaluate(() => {
        for (let presses = 0; presses < 100; presses += 1) {
            document.activeElement!.dispatchEvent(
                new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true, cancelable: true}),
            );
        }
    });
    expect(await focused_name(page)).toBe(topic_name("Denmark", 100));
    await expect(page.locator(":focus")).toBeInViewport();

    // A page down goes at most a page and a row further.
    const page_rows = await page.evaluate(() => {
        const row = document.activeElement!.closest(".inbox-row")!;
        const page_height = row.closest(".inbox-view")!.clientHeight;
        return Math.ceil(page_height / row.getBoundingClientRect().height);
    });
    await page.evaluate(() => {
        for (let presses = 0; presses < 3; presses += 1) {
            document.activeElement!.dispatchEvent(
                new KeyboardEvent("keydown", {key: "PageDown", bubbles: true, cancelable: true}),
            );
        }
    });
    expect(await focused_name(page)).toBe(topic_name("Denmark", 100 + 3 * page_rows));

    // Tab goes on from there, and stays in order.
    await page.keyboard.press("ArrowDown");
    const row = rows.filter({has: page.locator(":focus")});
    await expect(row).toContainText(topic_name("Denmark", 101 + 3 * page_rows));

    // A jump to the end draws the rows there, and not all between.
    await view.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
    });
    await expect(rows.last()).toContainText(topic_name("Verona", TOPICS_PER_CHANNEL - 1));
    await expect(rows.last()).toBeInViewport();
    expect(await rows.count()).toBeLessThan(400);
    // The space for the rows not drawn is as high as they are.
    const new_height = await view.evaluate((element) => element.scrollHeight);
    expect(Math.abs(new_height - height)).toBeLessThan(20);

    // Collapsing the first channel shows the second's topics.
    await view.evaluate((element) => {
        element.scrollTop = 0;
    });
    await page.getByRole("button", {name: "Denmark", exact: true}).click();
    await expect(rows.filter({hasText: topic_name("Verona", 0)})).toBeInViewport();

    // The filter looks through topics that are not drawn too.
    const filter = page.getByRole("textbox", {name: "Filter conversations"});
    await filter.fill(topic_name("Verona", 150));
    await expect(rows).toHaveCount(1);
    await filter.fill("");
    await expect(rows.filter({hasText: topic_name("Verona", 0)})).toBeInViewport();
});

test("the focus moves to the next of many topics when one is read", async ({page, me}) => {
    await add_unread_topics(page, {Denmark: await get_channel_id(me, "Denmark")});
    // The server has no such messages to mark.
    await page.route("**/json/messages/flags**", async (route) => {
        await route.fulfill({
            json: {
                result: "success",
                msg: "",
                processed_count: 1,
                updated_count: 1,
                first_processed_id: 1,
                last_processed_id: 1,
                found_oldest: true,
                found_newest: true,
                messages: [],
                ignored_because_not_subscribed_channels: [],
            },
        });
    });
    await page.goto("/#inbox");
    const view = page.locator(".inbox-view");
    await expect(page.locator(".inbox-row").first()).toBeVisible({timeout: 20_000});
    // The rows above the focused one are drawn after it is focused.
    await view.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
    });
    const last = page.locator(".inbox-row").last();
    await expect(last).toContainText(topic_name("Denmark", TOPICS_PER_CHANNEL - 1));
    const target = page.locator(".inbox-row", {hasText: topic_name("Denmark", 290)});
    await target.locator(".view-unread-count").focus();
    await view.evaluate((element) => {
        element.scrollTop -= 0.3 * element.clientHeight;
    });
    await expect(target).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(target).toHaveCount(0);
    await expect(page.locator(".inbox-row:focus-within")).toContainText(topic_name("Denmark", 291));
});

test("Recent conversations numbers its rows, and draws those near the screen", async ({
    page,
    me,
}) => {
    const channel_id = await get_channel_id(me, "Verona");
    await page.route("**/json/messages?**", async (route) => {
        await route.fulfill({
            json: {
                ...no_messages,
                messages: Array.from({length: 300}, (_, index) => ({
                    id: 100_000_000 + index,
                    type: "stream",
                    stream_id: channel_id,
                    display_recipient: "Verona",
                    subject: topic_name("recent", 299 - index),
                    topic_links: [],
                    sender_id: me.user_id,
                    sender_full_name: me.full_name,
                    sender_email: "ZOE@zulip.com",
                    avatar_url: null,
                    timestamp: 1_764_000_000 + index,
                    content: "<p>Hello.</p>",
                    flags: ["read"],
                    reactions: [],
                    submessages: [],
                    is_me_message: false,
                })),
            },
        });
    });
    await page.goto("/#recent");
    const table = page.getByRole("table", {name: "Recent conversations"});
    const rows = page.locator(".recent-row");
    await expect(table).toHaveAttribute("aria-rowcount", "301", {timeout: 20_000});
    expect(await rows.count()).toBeLessThan(120);
    await expect(rows.first()).toHaveAttribute("aria-rowindex", "2");
    await page.locator(".recent-view").evaluate((element) => {
        element.scrollTop = element.scrollHeight;
    });
    await expect(rows.last()).toContainText(topic_name("recent", 299));
    await expect(rows.last()).toHaveAttribute("aria-rowindex", "301");
});

test("the left sidebar shows all of a channel's many topics", async ({page, me}) => {
    const channel_id = await get_channel_id(me, "Verona");
    await page.route("**/json/users/me/*/topics**", async (route) => {
        await route.fulfill({
            json: {
                result: "success",
                msg: "",
                topics: Array.from({length: 300}, (_, index) => ({
                    name: topic_name("sidebar", index),
                    max_id: 100_000_000 - index,
                })),
            },
        });
    });
    const current = topic_name("sidebar", 250);
    await page.goto(`/#narrow/channel/${channel_id}-Verona/topic/${encodeURIComponent(current)}`);
    await page.getByRole("button", {name: "Show all topics"}).click();
    // The current topic shows, wherever it is.
    const current_row = page.locator(".topic-item.is-active");
    await expect(current_row).toContainText(current);
    await expect(current_row).toBeInViewport();
    await expect(current_row).toHaveAttribute("aria-posinset", "251");
    await expect(current_row).toHaveAttribute("aria-setsize", "300");
    // So do its neighbors, and not every topic.
    const topics = page.locator(".topic-item");
    await expect(topics.filter({hasText: topic_name("sidebar", 249)})).toBeInViewport();
    expect(await topics.count()).toBeLessThan(200);

    // The filter's cursor visits the topics in order, also when the
    // arrow key repeats faster than the list scrolls.
    const filter = page.getByRole("combobox", {name: "Filter topics"});
    await filter.fill("long list");
    const cursor = page.locator(".topic-row[data-row-cursor]");
    await expect(cursor).toContainText(topic_name("sidebar", 0));
    await filter.evaluate((element) => {
        for (let presses = 0; presses < 100; presses += 1) {
            element.dispatchEvent(
                new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true, cancelable: true}),
            );
        }
    });
    await expect(cursor).toContainText(topic_name("sidebar", 100));
    await expect(cursor).toBeInViewport();
});

test("Inbox opens where it was left, after a visit to a conversation", async ({page, me}) => {
    await add_unread_topics(page, {Denmark: await get_channel_id(me, "Denmark")});
    await page.goto("/#inbox");
    const view = page.locator(".inbox-view");
    await expect(page.locator(".inbox-row").first()).toContainText(topic_name("Denmark", 0), {
        timeout: 20_000,
    });
    // Scrolling a focused row away moves the focus to what is shown.
    await page.keyboard.press("ArrowDown");
    await view.evaluate((element) => {
        element.scrollTop = 4000;
    });
    const focused = page.locator(".inbox-row:focus-within");
    await expect(focused).toBeInViewport();
    const topic = await focused.getAttribute("data-topic");
    expect(topic).not.toBe(topic_name("Denmark", 0));

    await page.keyboard.press("Enter");
    await expect(view).toBeHidden();
    await page.goBack();
    await expect(page.locator(".inbox-row:focus-within")).toHaveAttribute("data-topic", topic!);
    await expect(focused).toBeInViewport();
    expect(await view.evaluate((element) => element.scrollTop)).toBeGreaterThan(3000);
});

test("the channels and user groups settings draw the rows near the screen", async ({page, me}) => {
    const channel_id = await get_channel_id(me, "Verona");
    const padded = (index: number): string => String(index).padStart(3, "0");
    await page.route("**/json/register", async (route) => {
        const response = await route.fetch();
        const register = z
            .looseObject({
                subscriptions: z.array(z.looseObject({stream_id: z.number()})),
                realm_user_groups: z.array(z.looseObject({is_system_group: z.boolean()})),
            })
            .parse(await response.json());
        const channel = register.subscriptions.find((each) => each.stream_id === channel_id);
        const group = register.realm_user_groups.find((each) => !each.is_system_group);
        await route.fulfill({
            response,
            json: {
                ...register,
                subscriptions: [
                    ...register.subscriptions,
                    ...Array.from({length: 300}, (_, index) => ({
                        ...channel,
                        stream_id: 1_000_000 + index,
                        rendered_description: "<p>One of many.</p>",
                        name: `zz long ${padded(index)}`,
                    })),
                ],
                realm_user_groups: [
                    ...register.realm_user_groups,
                    ...Array.from({length: 300}, (_, index) => ({
                        ...group,
                        id: 1_000_000 + index,
                        name: `zz long ${padded(index)}`,
                    })),
                ],
            },
        });
    });

    // A link shows the channel's row, wherever it is.
    await page.goto("/#channels/1000200/zz-long-200/general");
    const channels = page.locator(".channels-overlay-row");
    const open_channel = page.locator(".channels-overlay-row.is-highlighted");
    await expect(open_channel).toContainText("zz long 200", {timeout: 20_000});
    await expect(open_channel).toBeInViewport();
    await expect(channels.filter({hasText: "zz long 199"})).toBeInViewport();
    expect(await channels.count()).toBeLessThan(150);
    // The arrow keys go on from there.
    for (const index of [201, 202, 203]) {
        await page.keyboard.press("ArrowDown");
        await expect(open_channel).toContainText(`zz long ${padded(index)}`);
        await expect(open_channel).toBeInViewport();
        await expect(open_channel.getByRole("link")).toBeFocused();
    }
    await page.getByRole("list", {name: "Channels"}).evaluate((element) => {
        element.scrollTop = element.scrollHeight;
    });
    const count = await channels.first().getAttribute("aria-setsize");
    await expect(channels.last()).toHaveAttribute("aria-posinset", count!);
    await expect(channels.last()).toBeInViewport();

    await page.goto("/#groups/all");
    const groups = page.locator(".groups-overlay-row");
    await expect(groups.first()).toBeVisible();
    expect(await groups.count()).toBeLessThan(120);
    await page.getByRole("list", {name: "User groups"}).evaluate((element) => {
        element.scrollTop = element.scrollHeight;
    });
    await expect(groups.last()).toContainText("zz long 299");
    await expect(groups.last()).toBeInViewport();
});
