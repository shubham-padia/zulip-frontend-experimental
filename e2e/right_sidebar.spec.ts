import * as z from "zod/mini";

import {expect, test} from "./fixtures.ts";
import {dev_login, send_direct_message, set_presence, set_user_list_style} from "./zulip_api.ts";

test.use({user_email: "prospero@zulip.com", viewport: {width: 1440, height: 900}});

test("the user list shows presence, filters, and opens a conversation", async ({page, othello}) => {
    const hamlet = await dev_login("hamlet@zulip.com");
    await set_presence(othello, "active");
    // An idle ping cannot make Hamlet idle while another client, such
    // as a test running as Hamlet, was active in the last few minutes.
    // So the register response gets an idle Hamlet instead.
    await page.route("**/json/register", async (route) => {
        const response = await route.fetch();
        const body = z
            .looseObject({
                presences: z.record(z.string(), z.unknown()),
                server_timestamp: z.number(),
            })
            .parse(await response.json());
        const now = Math.floor(body.server_timestamp);
        body.presences[String(hamlet.user_id)] = {
            active_timestamp: now - 60 * 60,
            idle_timestamp: now,
        };
        await route.fulfill({response, json: body});
    });
    await send_direct_message(othello, [(await dev_login("prospero@zulip.com")).user_id], "Hi!");
    await page.goto("/#feed");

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
        await page.goto("/#feed");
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
    await page.goto("/#feed");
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

test("the user list menu changes the user list style", async ({page, me, othello}) => {
    await set_user_list_style(me, "with_avatar");
    await page.goto("/#feed");
    const user_list = page.getByRole("complementary", {name: "Users"});
    const my_row = user_list.locator(`.buddy-row[data-user-id="${String(me.user_id)}"]`);
    await expect(my_row.locator(".buddy-avatar")).toBeVisible();

    const menu_button = user_list.getByRole("button", {name: "User list menu"});
    await menu_button.click();
    const menu = page.getByRole("menu", {name: "User list menu"});
    await expect(menu.getByRole("menuitemradio", {name: "Show avatar"})).toHaveAttribute(
        "aria-checked",
        "true",
    );
    await expect(
        menu.getByRole("menuitem", {name: "Invite users to organization"}),
    ).toHaveAttribute("href", "#invite");

    const saved = page.waitForResponse("**/json/settings");
    await menu.getByRole("menuitemradio", {name: "Compact"}).click();
    await expect(menu).toBeHidden();
    await expect(my_row.locator(".buddy-avatar")).toBeHidden();
    await expect(my_row.locator(".buddy-presence-dot")).toBeVisible();
    await saved;

    // A change from another client shows live.
    await set_user_list_style(me, "with_status");
    await menu_button.click();
    await expect(menu.getByRole("menuitemradio", {name: "Show status text"})).toHaveAttribute(
        "aria-checked",
        "true",
    );
    await page.keyboard.press("Escape");
    await expect(
        user_list.locator(`.buddy-row[data-user-id="${String(othello.user_id)}"]`),
    ).toBeVisible();

    await set_user_list_style(me, "with_avatar");
    await expect(my_row.locator(".buddy-avatar")).toBeVisible();
});
