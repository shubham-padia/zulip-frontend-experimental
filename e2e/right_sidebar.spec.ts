import {expect, test} from "./fixtures.ts";
import {dev_login, send_direct_message, set_presence} from "./zulip_api.ts";

test.use({user_email: "prospero@zulip.com", viewport: {width: 1440, height: 900}});

test("the user list shows presence, filters, and opens a conversation", async ({page, othello}) => {
    const hamlet = await dev_login("hamlet@zulip.com");
    await set_presence(othello, "active");
    await set_presence(hamlet, "idle");
    await send_direct_message(othello, [(await dev_login("prospero@zulip.com")).user_id], "Hi!");
    await page.goto("/");

    const user_list = page.getByRole("complementary", {name: "Users"});
    const row = (user_id: number): ReturnType<typeof page.locator> =>
        user_list.locator(`.buddy-row[data-user-id="${String(user_id)}"]`);
    await expect(row(othello.user_id)).toContainText("Active now");
    await expect(row(othello.user_id).locator(".user-circle-active")).toBeVisible();
    await expect(row(hamlet.user_id).locator(".user-circle-idle")).toBeVisible();
    await expect(row(othello.user_id).locator(".buddy-unread-count")).not.toHaveText("");
    await expect(user_list.getByText("(you)")).toBeVisible();

    const filter = user_list.getByRole("searchbox", {name: "Filter users"});
    await filter.fill("othel");
    await expect(user_list.locator(".buddy-row")).toHaveCount(1);
    await filter.fill("nobody at all");
    await expect(user_list.locator(".buddy-row")).toHaveCount(0);
    await expect(user_list.getByText("No matching users.")).toBeVisible();
    await filter.press("Escape");
    await expect(filter).toHaveValue("");

    await row(othello.user_id).click();
    await expect(page).toHaveURL(new RegExp(`#narrow/dm/${String(othello.user_id)}-`));
    await expect(page.locator(".narrow-title-name")).toHaveText(othello.full_name);
    await expect(user_list.getByRole("button", {name: "This conversation (2)"})).toBeVisible();
});

test.describe("at 1100px wide", () => {
    test.use({viewport: {width: 1100, height: 800}});

    test("the user list opens as an overlay and closes on Escape", async ({page}) => {
        await page.goto("/");
        await expect(page.locator(".message-feed .message-row").first()).toBeVisible();
        const user_list = page.getByRole("complementary", {name: "Users"});
        const toggle = page.getByRole("button", {name: "Users"});
        await expect(user_list).toBeHidden();
        await toggle.click();
        await expect(user_list).toBeVisible();
        await expect(user_list.getByRole("searchbox", {name: "Filter users"})).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(user_list).toBeHidden();
        await expect(toggle).toBeFocused();
    });
});

test("W filters the user list, and the keyboard opens a conversation", async ({page, othello}) => {
    await page.goto("/");
    await expect(page.locator(".message-feed .message-row").first()).toBeVisible();
    const user_list = page.getByRole("complementary", {name: "Users"});
    await expect(user_list.getByRole("link", {name: "Invite to organization"})).toHaveAttribute(
        "href",
        "#invite",
    );

    await page.keyboard.press("w");
    const filter = user_list.getByRole("searchbox", {name: "Filter users"});
    await expect(filter).toBeFocused();
    await page.keyboard.type("othel");
    const othello_row = user_list.locator(`.buddy-row[data-user-id="${String(othello.user_id)}"]`);
    await expect(othello_row).toHaveClass(/buddy-row-highlighted/);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`#narrow/dm/${String(othello.user_id)}-`));
    await expect(filter).toHaveValue("");
    await expect(filter).not.toBeFocused();

    // With the focus in the list, the arrow keys move it between rows.
    const header = user_list.getByRole("button", {name: "This conversation (2)"});
    await header.focus();
    await page.keyboard.press("ArrowDown");
    await expect(user_list.locator(".buddy-row").first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(user_list.locator(".buddy-row").nth(1)).toBeFocused();
});
