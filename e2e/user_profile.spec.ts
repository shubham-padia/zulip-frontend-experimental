import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {
    archive_channel,
    create_channel,
    dev_login,
    get_subscriptions,
    send_channel_message,
    set_user_full_name,
} from "./zulip_api.ts";

test.use({user_email: "desdemona@zulip.com", viewport: {width: 1440, height: 900}});

test("the profile opens from the user card and closes back to the view", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("user profile");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Look me up");
    await open_topic(page, me, topic);
    const view_hash = await page.evaluate(() => window.location.hash);

    const message = page.locator(".message-row", {hasText: "Look me up"});
    await message.locator(".message-sender-name").click();
    const card = page.getByRole("dialog", {name: othello.full_name});
    await card.getByRole("menuitem", {name: "View profile"}).click();

    const profile = page.locator("dialog.user-profile");
    await expect(profile).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`#user/${String(othello.user_id)}$`));
    await expect(profile.locator(".user-profile-name")).toHaveText(othello.full_name);
    const channels = profile.getByRole("list", {name: "Channels"});
    await expect(channels.getByRole("listitem").first()).toBeVisible();
    const show_all = profile.getByRole("button", {name: /^Show \d+ more$/});
    if (await show_all.first().isVisible()) {
        await show_all.first().click();
    }
    await expect(profile.locator(".user-profile-user-id .user-profile-field-value")).toHaveText(
        String(othello.user_id),
    );

    // Everything is on one page.
    await expect(channels).toContainText(CHANNEL);
    await expect(profile.getByRole("heading", {name: "User groups"})).toBeAttached();
    // The part at the left never needs to scroll.
    for (const height of [900, 600]) {
        await page.setViewportSize({width: 1440, height});
        const hidden_height = await profile
            .locator(".user-profile-person")
            .evaluate((element) => element.scrollHeight - element.clientHeight);
        expect(hidden_height).toBe(0);
    }

    await page.keyboard.press("Escape");
    await expect(profile).toBeHidden();
    await expect.poll(async () => page.evaluate(() => window.location.hash)).toBe(view_hash);
    await expect(message).toBeVisible();
});

test("the personal menu opens the user's own profile", async ({page, me}) => {
    await page.goto("/#feed");
    const navbar = page.getByRole("banner");
    await navbar.getByRole("button", {name: "Personal menu"}).click();
    await page.getByRole("menuitem", {name: "View your profile"}).click();
    const profile = page.locator("dialog.user-profile");
    await expect(profile.locator(".user-profile-name")).toHaveText(me.full_name);
    await profile.getByRole("button", {name: "Close"}).first().click();
    await expect(profile).toBeHidden();
    await expect(page).toHaveURL(/#feed$/);
});

test("an administrator renames a user from the profile", async ({page, me}) => {
    // The server's API cannot create users without a permission that
    // only a management command grants. So this renames a user that
    // `populate_db` always creates, and whose name no other spec
    // checks.
    const user = await dev_login("imported-user@zulip.com");
    const new_name = `${user.full_name} renamed`;
    try {
        await page.goto(`/#user/${String(user.user_id)}`);
        const profile = page.locator("dialog.user-profile");
        await profile.getByRole("button", {name: "Manage user"}).click();
        const name = profile.getByRole("textbox", {name: "Name", exact: true});
        await name.fill(new_name);
        await profile.getByRole("button", {name: "Save changes"}).click();
        await expect(profile.getByRole("status")).toHaveText("Saved");
        // The header updates from the realm_user event.
        await expect(profile.locator(".user-profile-name")).toHaveText(new_name);
    } finally {
        await set_user_full_name(me, user.user_id, user.full_name);
    }
    await expect(page.locator("dialog.user-profile .user-profile-name")).toHaveText(user.full_name);
});

test("a channel is joined from its card", async ({page, me, othello}) => {
    const channel = unique_topic("channel card");
    const channel_id = await create_channel(othello, channel);
    try {
        await page.goto(`/#user/${String(othello.user_id)}`);
        const profile = page.locator("dialog.user-profile");
        await profile.getByPlaceholder("Filter").first().fill(channel);
        const name = profile.getByRole("button", {name: channel});
        await name.click();

        const card = page.getByRole("dialog", {name: channel});
        await expect(card).toContainText("Othello");
        await expect(card.getByRole("link", {name: "Look inside"})).toBeFocused();
        await card.getByRole("button", {name: "Join channel"}).click();
        const open_link = card.getByRole("link", {name: "Open channel"});
        await expect(open_link).toBeFocused();
        await expect(card.getByRole("button", {name: "Join channel"})).toBeHidden();
        const subscriptions = await get_subscriptions(me);
        expect(subscriptions.map(({stream_id}) => stream_id)).toContain(channel_id);

        // Joining changes the channel's row, which the card stays beside.
        await page.keyboard.press("Escape");
        await expect(card).toBeHidden();
        await expect(name).toBeFocused();
        await name.press("Enter");
        await expect(open_link).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(card).toBeHidden();
        await expect(profile).toBeHidden();
        await expect(page).toHaveURL(new RegExp(`#narrow/channel/${String(channel_id)}-`));
    } finally {
        await archive_channel(othello, channel_id);
    }
});
