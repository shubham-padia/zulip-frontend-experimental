import {expect, test} from "./fixtures.ts";

test("dev login is kept across a reload, and logging out clears it", async ({page}) => {
    await page.goto("/");
    await page.getByRole("button", {name: "prospero@zulip.com"}).click();

    const navbar = page.getByRole("banner");
    await expect(navbar.getByRole("link", {name: "Zulip Dev"})).toBeVisible();
    await expect(page.getByRole("navigation", {name: "Channels and topics"})).toBeVisible();

    // No script can read the session.
    expect(await page.evaluate(() => document.cookie)).not.toContain("sessionid");
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("api_key");

    await page.reload();
    await expect(page.getByRole("navigation", {name: "Channels and topics"})).toBeVisible();
    await expect(page.getByRole("button", {name: "prospero@zulip.com"})).toHaveCount(0);

    await navbar.getByRole("button", {name: "Personal menu"}).click();
    await page.getByRole("menuitem", {name: "Log out"}).click();
    await expect(page.getByRole("button", {name: "prospero@zulip.com"})).toBeVisible();

    await page.reload();
    await expect(page.getByRole("button", {name: "prospero@zulip.com"})).toBeVisible();
});

test("logging in as someone else in another tab moves this one too", async ({page, context}) => {
    await page.goto("/");
    await page.getByRole("button", {name: "prospero@zulip.com"}).click();
    const personal_menu = page.getByRole("banner").getByRole("button", {name: "Personal menu"});
    await personal_menu.click();
    await expect(page.getByRole("menuitem", {name: "Log out"})).toBeVisible();

    const other_page = await context.newPage();
    await other_page.goto("/");
    await other_page.getByRole("banner").getByRole("button", {name: "Personal menu"}).click();
    await other_page.getByRole("menuitem", {name: "Log out"}).click();
    await expect(page.getByRole("button", {name: "aaron@zulip.com"})).toBeVisible();
    await other_page.getByRole("button", {name: "aaron@zulip.com"}).click();
    await personal_menu.click();
    await expect(page.getByRole("banner").getByText("aaron")).toBeVisible();
});
