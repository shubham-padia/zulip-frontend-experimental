import type {Page} from "@playwright/test";

import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {
    dev_login_cookies,
    get_drafts,
    get_topic_message_ids,
    send_channel_message,
} from "./zulip_api.ts";

// What the user typed and sent, and where they were reading, outlive
// a lost connection, event queue or session, and the app catches up.
test.use({user_email: "desdemona@zulip.com", viewport: {width: 1440, height: 900}});

const feed_text = (page: Page): ReturnType<Page["locator"]> =>
    page.locator(".message-feed .message-body");

async function write_reply(page: Page, text: string): Promise<void> {
    await page.locator(".message-feed .message-row").first().waitFor();
    await page.keyboard.press("r");
    await page.locator(".compose-textarea").fill(text);
}

async function send(page: Page): Promise<void> {
    await page.getByRole("button", {name: "Send", exact: true}).click();
}

// Deletes the page's event queue on the server, as the server does
// when no client has polled it for ten minutes. Returns once the
// page has registered again.
async function expire_queue(page: Page): Promise<void> {
    const poll = await page.waitForRequest(
        (request) => request.method() === "GET" && request.url().includes("/json/events?"),
    );
    const queue_id = new URL(poll.url()).searchParams.get("queue_id") ?? "";
    const registered = page.waitForResponse("**/json/register");
    await page.evaluate(async (id) => {
        const response = await fetch("/accounts/password/reset/");
        const document = new DOMParser().parseFromString(await response.text(), "text/html");
        const token = document.querySelector<HTMLInputElement>('input[name="csrfmiddlewaretoken"]');
        await fetch(`/json/events?${new URLSearchParams({queue_id: id}).toString()}`, {
            method: "DELETE",
            headers: {"X-CSRFToken": token?.value ?? ""},
        });
    }, queue_id);
    await registered;
}

test("an expired event queue keeps the place, the edit and the message being written", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("queue");
    const mine = await send_channel_message(me, {channel: CHANNEL, topic}, "Please edit me.");
    const lines = Array.from({length: 40}, (_, index) => `line ${index}`).join("\n\n");
    // Three of them fill the feed. In a shorter feed, new messages would
    // move the others up.
    await send_channel_message(othello, {channel: CHANNEL, topic}, lines);
    await send_channel_message(othello, {channel: CHANNEL, topic}, lines);
    await send_channel_message(othello, {channel: CHANNEL, topic}, lines);
    await open_topic(page, me, topic);
    await write_reply(page, "Half written");
    const list = page.locator(".message-feed-list");
    await list.evaluate((element) => {
        element.scrollTop = 0;
    });
    const row = page.locator(`.message-row[data-message-id="${mine}"]`);
    await row.hover();
    await row.getByRole("button", {name: "Edit message (e)"}).click();
    const field = row.locator("textarea");
    await expect(field).toHaveValue("Please edit me.");
    await field.fill("Half edited");
    const top = (await row.boundingBox())?.y;

    // The message makes the page poll anew.
    const expired = expire_queue(page);
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Newest so far.");
    await expired;
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Sent after that.");
    await expect(page.locator(".compose-textarea")).toHaveValue("Half written");
    await expect(field).toHaveValue("Half edited");
    expect((await row.boundingBox())?.y).toBe(top);
    await list.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
    });
    await expect(feed_text(page).last()).toHaveText("Sent after that.");
    // The edit is there again when its message is.
    await list.evaluate((element) => {
        element.scrollTop = 0;
    });
    await expect(field).toHaveValue("Half edited");
});

test("a message whose answer was lost is sent once", async ({page, me, othello}) => {
    const topic = unique_topic("answer");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Hello?");
    await open_topic(page, me, topic);
    let mode: "lose the answer" | "refuse" | "send" = "lose the answer";
    await page.route("**/json/messages", async (route) => {
        if (route.request().method() !== "POST" || mode === "send") {
            await route.fallback();
            return;
        }
        if (mode === "lose the answer") {
            await route.fetch();
        }
        await route.abort();
    });
    await write_reply(page, "Only once");
    await send(page);
    const retry = page.getByRole("button", {name: "Retry"});
    await expect(feed_text(page)).toHaveText(["Hello?", "Only once"]);
    // The message's own event makes up for the lost answer: the row
    // gets the server's ID in place of the local one, a fraction.
    await expect(page.locator(".message-row").last()).toHaveAttribute("data-message-id", /^\d+$/);
    await expect(retry).toBeHidden();

    mode = "refuse";
    await page.locator(".compose-textarea").fill("Retry");
    await send(page);
    await expect(retry).toBeVisible();
    mode = "send";
    await retry.dblclick();
    await expect(retry).toBeHidden();
    await expect
        .poll(async () => (await get_topic_message_ids(me, {channel: CHANNEL, topic})).length)
        .toBe(3);
    await expect(feed_text(page)).toHaveText(["Hello?", "Only once", "Retry"]);
    // Neither is left as a draft, to be sent again.
    await expect
        .poll(async () => (await get_drafts(me)).filter((draft) => draft.topic === topic))
        .toEqual([]);
});

test("catches up by itself once the network is back", async ({page, context, me, othello}) => {
    const topic = unique_topic("offline");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Before.");
    await open_topic(page, me, topic);
    await expect(feed_text(page)).toHaveText(["Before."]);
    await context.setOffline(true);
    await write_reply(page, "Written offline");
    await send(page);
    await expect(page.getByRole("button", {name: "Retry"})).toBeVisible();
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Missed.");
    // Until then, the app tries less and less often.
    await page.waitForTimeout(8000);
    await context.setOffline(false);
    await expect(feed_text(page).filter({hasText: "Missed."})).toBeVisible({timeout: 2000});
    await page.getByRole("button", {name: "Retry"}).click();
    await expect(feed_text(page).last()).toHaveText("Written offline");
    await expect(page.getByRole("button", {name: "Retry"})).toBeHidden();
});

test("polls at once after the computer slept", async ({page, me, othello}) => {
    const topic = unique_topic("sleep");
    await page.clock.install();
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Good night.");
    await open_topic(page, me, topic);
    await expect(feed_text(page)).toHaveText(["Good night."]);
    // The poll that would bring the last message gets no answer.
    let asleep = true;
    await page.route("**/json/events?**", async (route) => {
        if (route.request().method() !== "GET") {
            await route.fallback();
            return;
        }
        try {
            const response = await route.fetch();
            if (!asleep || !(await response.text()).includes("Good morning.")) {
                await route.fulfill({response});
            }
        } catch {
            // The page gave up on the poll.
        }
    });
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Zzz.");
    await expect(feed_text(page)).toHaveText(["Good night.", "Zzz."]);
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Good morning.");
    asleep = false;
    await page.clock.fastForward("03:00:00");
    await expect(feed_text(page)).toHaveText(["Good night.", "Zzz.", "Good morning."]);
});

test("a view that could not load tries again by itself", async ({page, me, othello}) => {
    const topic = unique_topic("load");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Here at last.");
    let failures = 3;
    await page.route("**/json/messages?**", async (route) => {
        failures -= 1;
        await (failures >= 0
            ? route.fulfill({status: 502, body: "Bad gateway"})
            : route.fallback());
    });
    await open_topic(page, me, topic);
    await expect(page.locator(".message-feed .centered-page-title")).toHaveText(
        "Messages could not be loaded.",
    );
    await expect(feed_text(page)).toHaveText(["Here at last."], {timeout: 15_000});
});

test("the compose box is open again after signing in again", async ({
    page,
    context,
    me,
    othello,
}) => {
    const topic = unique_topic("session");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Who are you?");
    await open_topic(page, me, topic);
    await write_reply(page, "Me");
    await context.clearCookies();
    const login = page.getByRole("button", {name: "desdemona@zulip.com"});
    // The app may find out by itself, and load the login page just now.
    await expect(async () => {
        await page.evaluate(() => {
            document.dispatchEvent(new Event("visibilitychange"));
        });
        await expect(login).toBeVisible({timeout: 2000});
    }).toPass({timeout: 10_000});
    await login.click();
    await expect(page.locator(".compose-textarea")).toHaveValue("Me");
    await send(page);
    await expect(feed_text(page)).toHaveText(["Who are you?", "Me"]);

    // Signed in anew in another tab, which ends this tab's session:
    // the message goes back to the box. If an event tells the app
    // first, the box is open again before the message is sent. The page
    // reloads for the new session, so reading it can fail once.
    await page.locator(".compose-textarea").fill("Still me");
    await context.addCookies(await dev_login_cookies("desdemona@zulip.com"));
    await send(page);
    await expect(async () => {
        const typed = await page.locator(".compose-textarea").inputValue({timeout: 1000});
        const shown = await feed_text(page).allTextContents();
        expect([...shown, typed].filter((text) => text.trim() === "Still me")).toHaveLength(1);
    }).toPass({timeout: 10_000});
    await page.locator(".compose-textarea").fill("");
});

test("a new version of the app loads with the place and the message being written", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("update");
    const first = await send_channel_message(me, {channel: CHANNEL, topic}, "Reading this.");
    for (let index = 0; index < 20; index += 1) {
        await send_channel_message(othello, {channel: CHANNEL, topic}, `First\n\nLast ${index}`);
    }
    await open_topic(page, me, topic);
    await write_reply(page, "Half written");
    const row = page.locator(`.message-row[data-message-id="${first}"]`);
    await page.locator(".message-feed-list").hover();
    await page.mouse.wheel(0, -5000);
    await expect(row).toBeInViewport();

    // The server now has a page with another script, and says so.
    await page.route(
        (url) => url.pathname === "/",
        async (route) => {
            if (route.request().resourceType() !== "fetch") {
                await route.continue();
                return;
            }
            await route.fulfill({
                contentType: "text/html",
                body: '<script type="module" src="/assets/index-new.js"></script>',
            });
        },
    );
    const loaded = page.waitForEvent("load");
    await page.route(
        "**/json/events?*",
        async (route) => {
            await route.fulfill({
                json: {
                    result: "success",
                    msg: "",
                    events: [{type: "web_reload_client", immediate: true, id: 1000}],
                },
            });
        },
        {times: 1},
    );
    // The message ends the poll under way.
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Newest so far.");
    await loaded;
    await expect(page.locator(".compose-textarea")).toHaveValue("Half written");
    await expect(row).toBeInViewport();
    await expect(feed_text(page).filter({hasText: "Newest so far."})).not.toBeInViewport();
});
