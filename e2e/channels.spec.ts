import {expect, test} from "./fixtures.ts";
import {
    archive_channel,
    create_channel,
    get_channel_id,
    get_subscriptions,
    send_channel_message,
} from "./zulip_api.ts";

// Iago is an administrator, who may create channels and archive them
// again afterwards.
test.use({user_email: "iago@zulip.com", viewport: {width: 1440, height: 900}});

test("creates a channel, leaves it and joins it again", async ({page, me}) => {
    const name = `e2e channel ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    await page.goto("/#feed");
    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    const sidebar_channel = sidebar.locator(".channel-row .row-name", {hasText: name});

    await sidebar.getByRole("link", {name: "Create a channel"}).first().click();
    const form = page.getByRole("dialog", {name: "Create channel"});
    await expect(form).toBeVisible();
    await form.getByLabel("Channel name").fill(name);
    await form.getByLabel("Channel description").fill("Made by the end-to-end tests.");
    // As the web app, the subscribers are a second step.
    await form.getByRole("button", {name: "Continue to add subscribers"}).click();
    await form.getByRole("button", {name: "Create", exact: true}).click();

    // It opens the new channel.
    await expect(form).toBeHidden();
    await expect(page).toHaveURL(/#narrow\/channel\/\d+-e2e-channel-/);
    const channel_id = await get_channel_id(me, name);
    try {
        await expect(sidebar_channel).toBeVisible();

        await page.evaluate(() => {
            window.location.hash = "#channels/subscribed";
        });
        const overlay = page.getByRole("dialog", {name: "Channels"});
        const row = overlay.locator(`.channel-directory-row[data-stream-id="${channel_id}"]`);
        await expect(row).toContainText("Made by the end-to-end tests.");

        await row.getByRole("button", {name: "Unsubscribe"}).click();
        await expect(row.getByRole("button", {name: "Subscribe"})).toBeEnabled();
        await expect(sidebar_channel).toBeHidden();
        expect(
            (await get_subscriptions(me)).some(
                (subscription) => subscription.stream_id === channel_id,
            ),
        ).toBe(false);

        await row.getByRole("button", {name: "Subscribe"}).click();
        await expect(row.getByRole("button", {name: "Unsubscribe"})).toBeEnabled();
        await expect(sidebar_channel).toBeVisible();
        expect(await get_channel_id(me, name)).toBe(channel_id);

        // Esc goes back to the channel behind the overlay.
        await page.keyboard.press("Escape");
        await expect(overlay).toBeHidden();
        await expect(page).toHaveURL(new RegExp(`#narrow/channel/${channel_id}-`));
    } finally {
        await archive_channel(me, channel_id);
    }
});

test("names an archived channel in its narrow and its messages", async ({page, me}) => {
    const name = `e2e archived ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const channel_id = await create_channel(me, name);
    await send_channel_message(me, {channel: name, topic: "old news"}, "Before the archive.");
    await archive_channel(me, channel_id);
    await page.goto(`/#narrow/channel/${channel_id}-x`);
    const title = page.locator(".narrow-title");
    await expect(title.locator(".narrow-title-name")).toHaveText(name);
    await expect(title.locator(".narrow-title-archived")).toHaveText("(archived)");
    await expect(page.locator(".message-feed").getByText("Before the archive.")).toBeVisible();

    await page.goto(`/#narrow/channel/${channel_id}-x/search/archive`);
    const header = page.locator(".recipient-header-channel-name", {hasText: name});
    await expect(header).toHaveText(`${name}(archived)`);
});
