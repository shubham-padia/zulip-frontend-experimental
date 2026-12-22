import {expect, test, unique_topic} from "./fixtures.ts";
import {archive_channel, create_channel, dev_login, send_channel_message} from "./zulip_api.ts";

// Othello acts through the API in other tests, but no other test
// drives the app as him.
test.use({user_email: "othello@zulip.com"});

test("shows that the server is unreachable, and tries again on Try now", async ({page}) => {
    // As in the web app, the banner shows after eight failed polls,
    // which with the backoff takes 18 to 35 seconds.
    test.setTimeout(90_000);
    let offline = true;
    await page.route("**/json/events?**", async (route) => {
        await (offline && route.request().method() === "GET" ? route.abort() : route.continue());
    });
    await page.goto("/#feed");
    const banner = page.locator(".connection-error-banner");
    await expect(banner).toBeVisible({timeout: 60_000});
    await expect(banner).toContainText(/^Unable to connect to Zulip\. Trying to reconnect/);
    await expect(banner.getByRole("button", {name: "Try now"})).toBeVisible();

    offline = false;
    await banner.getByRole("button", {name: "Try now"}).click();
    await expect(banner).toBeHidden();
});

test("offers to subscribe in a channel the user is not subscribed to", async ({page}) => {
    const cordelia = await dev_login("cordelia@zulip.com");
    const name = unique_topic("channel");
    const channel_id = await create_channel(cordelia, name);
    try {
        await send_channel_message(cordelia, {channel: name, topic: "hello"}, "Welcome.");
        await page.goto(`/#narrow/channel/${channel_id}-x`);
        const banner = page.locator(".not-subscribed-banner");
        await expect(banner).toContainText(
            `Because you aren't subscribed to ${name}, you won't see new messages`,
        );
        await banner.getByRole("button", {name: "Subscribe"}).click();
        await expect(banner).toBeHidden();
        await expect(page.locator(".trailing-bookend")).toHaveText(
            `You subscribed to ${name}. Manage channel settings`,
        );
        // New messages come below the note.
        await send_channel_message(cordelia, {channel: name, topic: "hello"}, "Hello again.");
        await expect(page.locator(".subscription-divider")).toHaveText(
            `You subscribed to ${name}.`,
        );
        await expect(page.locator(".trailing-bookend")).toHaveText("");
        await expect(
            page.getByRole("navigation", {name: "Channels and topics"}).getByText(name),
        ).toBeVisible();
    } finally {
        const iago = await dev_login("iago@zulip.com");
        await archive_channel(iago, channel_id);
    }
});
