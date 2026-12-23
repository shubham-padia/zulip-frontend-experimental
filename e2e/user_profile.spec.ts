import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {dev_login, send_channel_message, set_user_full_name} from "./zulip_api.ts";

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
    await expect(profile.locator(".user-profile-user-id .user-profile-field-value")).toHaveText(
        String(othello.user_id),
    );

    await profile.getByRole("tab", {name: "Channels"}).click();
    await expect(profile.getByRole("list", {name: "Subscribed channels"})).toContainText(CHANNEL);
    // Like all fields, it shows its focus by its border and shadow, not
    // by the base styles' ring as well.
    const filter = profile.getByRole("textbox", {name: "Filter"});
    await filter.press("a");
    await expect(filter).toHaveCSS("outline-style", "none");
    await profile.getByRole("tab", {name: "User groups"}).click();
    await expect(profile.getByRole("tabpanel")).toBeVisible();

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
        await profile.getByRole("tab", {name: "Manage user"}).click();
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
