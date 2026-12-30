import type {Locator} from "@playwright/test";

import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {
    get_channel_id,
    get_message_flags,
    mark_all_as_read,
    send_channel_message,
    send_direct_message,
} from "./zulip_api.ts";

test.use({user_email: "desdemona@zulip.com", viewport: {width: 1280, height: 900}});

test("a topic opens at its first unread message, and End reads the rest", async ({
    page,
    me,
    othello,
}) => {
    // Sending the messages takes a while on the development server.
    test.setTimeout(90_000);
    const topic = unique_topic("first unread");
    // Array.fromAsync sends them one at a time, in order.
    const ids = await Array.fromAsync(
        ["Read already.", "First unread.", "Second unread.", "Third unread."],
        async (content) => send_channel_message(othello, {channel: CHANNEL, topic}, content),
    );
    await mark_all_as_read(me);
    // Messages sent after that are unread.
    const unread_ids = await Array.fromAsync(
        Array.from({length: 25}, (_, index) => `Unread message ${index + 1}.\n\nIts second line.`),
        async (content) => send_channel_message(othello, {channel: CHANNEL, topic}, content),
    );
    await open_topic(page, me, topic);
    const feed = page.locator(".message-feed");
    const selected = feed.locator(".message-row-selected");
    await expect(selected).toHaveAttribute("data-message-id", String(unread_ids[0]));
    await expect(selected).toHaveCount(1);
    // Its color shows before any key moved the selection.
    const background = async (row: Locator): Promise<string> =>
        row.evaluate((element) => getComputedStyle(element).backgroundColor);
    const pointed_at = feed.locator(`[data-message-id="${ids[3]}"]`);
    await pointed_at.hover();
    expect(await background(selected)).not.toBe(await background(pointed_at));

    // j moves down, and reads the message it moved past.
    await page.keyboard.press("j");
    await expect(selected).toHaveAttribute("data-message-id", String(unread_ids[1]));
    await expect.poll(async () => get_message_flags(me, unread_ids[0]!)).toContain("read");
    // k and the arrow keys move up, into the read messages.
    await page.keyboard.press("k");
    await page.keyboard.press("ArrowUp");
    await expect(selected).toHaveAttribute("data-message-id", String(ids[3]));
    await page.keyboard.press("ArrowDown");
    await expect(selected).toHaveAttribute("data-message-id", String(unread_ids[0]));

    // Page Down scrolls by a page, keeping the selection on screen.
    const list = feed.locator(".message-feed-list");
    const before = await list.evaluate((element) => element.scrollTop);
    await page.keyboard.press("PageDown");
    await expect
        .poll(async () => list.evaluate((element) => element.scrollTop))
        .toBeGreaterThan(before);
    await expect(selected).toBeInViewport();

    // End selects the newest message and reads every message.
    await page.keyboard.press("End");
    await expect(selected).toHaveAttribute("data-message-id", String(unread_ids.at(-1)));
    for (const id of [unread_ids[20]!, unread_ids.at(-1)!]) {
        await expect.poll(async () => get_message_flags(me, id)).toContain("read");
    }
    // Home selects the oldest message.
    await page.keyboard.press("Home");
    await expect(selected).toHaveAttribute("data-message-id", String(ids[0]));
    await expect(selected).toBeInViewport();

    // Keys typed into the search box are text, not shortcuts.
    await page.keyboard.press("/");
    await page.keyboard.type("jk");
    await expect(selected).toHaveAttribute("data-message-id", String(ids[0]));
});

test("n and p go to the next unread topic and conversation", async ({
    page,
    me,
    othello,
    small_channel,
}) => {
    const first = unique_topic("n first");
    const second = unique_topic("n second");
    // A channel of its own, as "n" also goes to the unread topics of
    // other tests.
    const {name: channel, channel_id} = small_channel;
    await mark_all_as_read(me);
    const first_id = await send_channel_message(
        othello,
        {channel, topic: first},
        "Unread in the first topic.",
    );
    const second_id = await send_channel_message(
        othello,
        {channel, topic: second},
        "Unread in the second topic.",
    );
    const dm_id = await send_direct_message(othello, [me.user_id], "An unread direct message.");

    // The topics are newest first, so the first topic is the next
    // unread one after the second.
    await page.goto(`/#narrow/channel/${channel_id}-x/topic/${encodeURIComponent(second)}`);
    const feed = page.locator(".message-feed");
    const selected = feed.locator(".message-row-selected");
    await expect(selected).toHaveAttribute("data-message-id", String(second_id));
    await expect.poll(async () => get_message_flags(me, second_id)).toContain("read");
    await page.keyboard.press("n");
    await expect(feed).toHaveAttribute("data-narrow-kind", "topic");
    await expect(selected).toHaveAttribute("data-message-id", String(first_id));

    await page.keyboard.press("p");
    await expect(feed).toHaveAttribute("data-narrow-kind", "dm");
    await expect(selected).toHaveAttribute("data-message-id", String(dm_id));
    await expect.poll(async () => get_message_flags(me, dm_id)).toContain("read");
    await page.keyboard.press("p");
    await expect(page.getByText("You have no more unread direct messages.")).toBeVisible();
});

test("the selected message keeps its place when going to its channel, back, and on a reload", async ({
    page,
    me,
    othello,
}) => {
    test.setTimeout(90_000);
    const topic = unique_topic("keeps place");
    // Far enough from the end of the feed to scroll both ways.
    const ids = await Array.fromAsync(
        Array.from({length: 24}, (_, index) => `Message ${index + 1}.\n\nIts second line.`),
        async (content) => send_channel_message(othello, {channel: CHANNEL, topic}, content),
    );
    await mark_all_as_read(me);
    await open_topic(page, me, topic);
    const selected = page.locator(".message-feed .message-row-selected");
    await expect(selected).toHaveAttribute("data-message-id", String(ids.at(-1)));
    const earlier_ids = ids.slice(-13, -1).toReversed();
    for (const id of earlier_ids) {
        await page.keyboard.press("k");
        await expect(selected).toHaveAttribute("data-message-id", String(id));
    }
    const message_id = String(ids.at(-13));
    const top = async (): Promise<number> => Math.round((await selected.boundingBox())?.y ?? NaN);
    const topic_top = await top();

    await page.keyboard.press("s");
    await expect(page.locator('.message-feed[data-narrow-kind="channel"]')).toBeVisible();
    await expect(selected).toHaveAttribute("data-message-id", message_id);
    await expect.poll(async () => Math.abs((await top()) - topic_top)).toBeLessThan(3);

    await page.goBack();
    await expect(page.locator('.message-feed[data-narrow-kind="topic"]')).toBeVisible();
    await expect(selected).toHaveAttribute("data-message-id", message_id);
    await expect.poll(async () => Math.abs((await top()) - topic_top)).toBeLessThan(3);

    // Drafts close as Zulip's overlay does.
    await page.keyboard.press("d");
    await expect(page.locator(".narrow-title-name")).toHaveText("Drafts");
    await page.keyboard.press("Escape");
    await expect(selected).toHaveAttribute("data-message-id", message_id);
    await expect.poll(async () => Math.abs((await top()) - topic_top)).toBeLessThan(3);

    await page.reload();
    await expect(selected).toHaveAttribute("data-message-id", message_id);
    await expect.poll(async () => Math.abs((await top()) - topic_top)).toBeLessThan(3);
});

test("going up to tall messages keeps the selected one on screen", async ({page, me}) => {
    test.setTimeout(90_000);
    const topic = unique_topic("tall above");
    const lines = Array.from({length: 9}, (_, index) => `Line ${index + 1}`).join("\n\n");
    // The list guesses the height of the tall ones until they are drawn.
    const ids = await Array.fromAsync(
        Array.from({length: 28}, (_, index) =>
            index < 16 ? `Message ${index + 1}.\n\n${lines}` : `Message ${index + 1}.`,
        ),
        async (content) => send_channel_message(me, {channel: CHANNEL, topic}, content),
    );
    await mark_all_as_read(me);
    await open_topic(page, me, topic);
    const selected = page.locator(".message-feed .message-row-selected");
    await expect(selected).toHaveAttribute("data-message-id", String(ids.at(-1)));
    const earlier_ids = ids.slice(4, -1).toReversed();
    for (const id of earlier_ids) {
        await page.keyboard.press("k");
        await expect(selected).toHaveAttribute("data-message-id", String(id));
        await expect(selected).toBeInViewport({ratio: 0.9});
    }
});

test("messages drawn while scrolling up leave what is on screen in place", async ({page, me}) => {
    test.setTimeout(90_000);
    const topics = [unique_topic("tall one"), unique_topic("tall two")];
    const lines = Array.from({length: 9}, (_, index) => `Line ${index + 1}`).join("\n\n");
    // The list guesses the height of each until it is drawn.
    const ids = await Array.fromAsync(Array.from({length: 24}).keys(), async (index) =>
        send_channel_message(
            me,
            {channel: CHANNEL, topic: topics[index % 2]!},
            index % 3 === 0 ? "Short." : lines,
        ),
    );
    await mark_all_as_read(me);
    const channel_id = await get_channel_id(me, CHANNEL);
    await page.goto(`/#narrow/channel/${channel_id}-${CHANNEL}/near/${ids.at(-1)}`);
    const list = page.locator(".message-feed-list");
    await expect(list.locator(`[data-message-id="${ids.at(-1)}"]`)).toBeInViewport();
    await list.hover();
    const row_top = async (id: number): Promise<number> =>
        list
            .locator(`[data-message-id="${id}"]`)
            .evaluate((element) => element.getBoundingClientRect().top);
    // The first row that starts on screen.
    const first_shown = async (): Promise<number> =>
        list.evaluate((element) => {
            const {top} = element.getBoundingClientRect();
            const row = [...element.querySelectorAll<HTMLElement>(".message-row")].find(
                (candidate) => candidate.getBoundingClientRect().top >= top,
            );
            return Number(row?.dataset["messageId"]);
        });
    for (let turn = 0; turn < 9; turn += 1) {
        const id = await first_shown();
        const before = await row_top(id);
        await page.mouse.wheel(0, -450);
        await expect.poll(async () => row_top(id)).not.toBe(before);
        // The list draws and measures in the next frames.
        await page.evaluate(async () => {
            for (let frame = 0; frame < 5; frame += 1) {
                await new Promise((resolve) => requestAnimationFrame(resolve));
            }
        });
        // The list places blocks of fractional heights at whole pixels.
        expect(Math.abs((await row_top(id)) - before - 450)).toBeLessThan(0.75);
    }
});

test("hiding a sidebar keeps the message being read in its place", async ({page, me, othello}) => {
    test.setTimeout(90_000);
    const topic = unique_topic("sidebar place");
    // Long enough to wrap differently at another width.
    const text = "Some words that wrap when the feed gets wider. ".repeat(12);
    await Array.fromAsync(Array.from({length: 16}).keys(), async (index) =>
        send_channel_message(
            index % 2 === 0 ? othello : me,
            {channel: CHANNEL, topic},
            `Message ${index}. ${text}`,
        ),
    );
    await mark_all_as_read(me);
    await open_topic(page, me, topic);
    const selected = page.locator(".message-feed .message-row-selected");
    const newest_id = await selected.getAttribute("data-message-id");
    const list = page.locator(".message-feed-list");
    await list.hover();
    // Scrolling loads the older messages. With a server this near,
    // they can come while the list still settles at its end and goes
    // back there, so start over once they are there.
    await page.mouse.wheel(0, -900);
    await expect
        .poll(async () => list.evaluate((element) => element.scrollHeight))
        .toBeGreaterThan(2200);
    const above_end = async (): Promise<number> =>
        list.evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop);
    await page.mouse.wheel(0, 9000);
    await expect.poll(above_end).toBeLessThan(2);
    await page.mouse.wheel(0, -900);
    await expect.poll(above_end).toBeGreaterThan(800);
    // The selection comes along.
    await expect(selected).not.toHaveAttribute("data-message-id", newest_id!);
    await expect(selected).toBeInViewport();
    const message_id = await selected.getAttribute("data-message-id");
    const top = async (): Promise<number> =>
        selected.evaluate((element) => element.getBoundingClientRect().top);
    const before = await top();
    const toggle = page.locator(".app-navbar button[aria-expanded]").first();
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect.poll(async () => Math.abs((await top()) - before)).toBeLessThan(2);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect.poll(async () => Math.abs((await top()) - before)).toBeLessThan(2);
    await expect(selected).toHaveAttribute("data-message-id", message_id!);
});

test("the selected message stays above the compose box when it opens", async ({
    page,
    me,
    othello,
}) => {
    test.setTimeout(90_000);
    const topic = unique_topic("reply below");
    const ids = await Array.fromAsync(
        Array.from({length: 25}, (_, index) => `Message ${index + 1}.\n\nIts second line.`),
        async (content) => send_channel_message(othello, {channel: CHANNEL, topic}, content),
    );
    await mark_all_as_read(me);
    await open_topic(page, me, topic);
    const feed = page.locator(".message-feed");
    await expect(feed.locator(`[data-message-id="${ids.at(-1)}"]`)).toBeVisible();
    // Away from the end, where the feed would stay anyway.
    await feed.hover();
    await page.mouse.wheel(0, -300);
    await page.waitForTimeout(400);
    // The lowest message that is wholly on screen.
    const lowest_id = await feed.evaluate((element) => {
        const {bottom} = element.getBoundingClientRect();
        return [...element.querySelectorAll<HTMLElement>("[data-message-id]")].findLast(
            (row) => row.getBoundingClientRect().bottom <= bottom,
        )?.dataset["messageId"];
    });
    const row = feed.locator(`[data-message-id="${lowest_id}"]`);
    await row.locator(".message-content").click();
    const compose = page.locator(".compose-textarea");
    await expect(compose).toBeFocused();
    await expect
        .poll(async () => {
            const row_box = await row.boundingBox();
            const compose_box = await page.locator(".compose").boundingBox();
            return row_box!.y + row_box!.height <= compose_box!.y;
        })
        .toBe(true);
});

test("one message at a time shows its buttons", async ({page, me}) => {
    const topic = unique_topic("one toolbar");
    const ids = await Array.fromAsync(["First.", "Second.", "Third."], async (content) =>
        send_channel_message(me, {channel: CHANNEL, topic}, content),
    );
    await open_topic(page, me, topic);
    const feed = page.locator(".message-feed");
    // Those that show, by whether their last button does.
    const showing = async (): Promise<(string | null)[]> =>
        feed
            .locator(".message-row")
            .evaluateAll((rows) =>
                rows
                    .filter(
                        (row) =>
                            getComputedStyle(row.querySelector(".message-control:last-child")!)
                                .opacity !== "0",
                    )
                    .map((row) => row.getAttribute("data-message-id")),
            );

    const selected = feed.locator(".message-row-selected");
    await expect(selected).toHaveCount(1);
    // One of them changes the selection.
    await page.keyboard.press("j");
    await page.keyboard.press("k");
    const selected_id = await selected.getAttribute("data-message-id");
    await expect.poll(showing).toEqual([selected_id]);

    const other_id = String(ids.find((id) => String(id) !== selected_id));
    await feed.locator(`[data-message-id="${other_id}"]`).hover();
    await expect.poll(showing).toEqual([other_id]);

    // A key takes them back, although the pointer has not moved.
    await page.keyboard.press("k");
    await expect
        .poll(async () => showing())
        .toEqual([await selected.getAttribute("data-message-id")]);
});

test("the message that scrolls under a resting pointer shows its buttons", async ({page, me}) => {
    const topic = unique_topic("rest");
    const lines = Array.from({length: 10}, (_, index) => `Line ${index + 1}`).join("\n\n");
    for (let sent = 0; sent < 8; sent += 1) {
        await send_channel_message(me, {channel: CHANNEL, topic}, lines);
    }
    await open_topic(page, me, topic);
    const list = page.locator(".message-feed-list");
    await list.hover();
    // Without the element that message_feed.css adds, some of them wait
    // until something else changes the layout.
    for (const step of [250, 250, 250, -250, 250, 250, -250, -250]) {
        const before = await list.evaluate((element) => element.scrollTop);
        await page.mouse.wheel(0, step);
        await expect
            .poll(async () => list.evaluate((element) => element.scrollTop))
            .not.toBe(before);
        await expect(list.locator(".message-row:hover")).toHaveCount(1, {timeout: 1000});
    }
});
