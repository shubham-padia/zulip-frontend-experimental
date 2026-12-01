import {ACCOUNT_STORAGE_KEY} from "../src/storage/account_storage.ts";

import {expect, test} from "./fixtures.ts";

test("dev login is kept across a reload, and logging out clears it", async ({page}) => {
    await page.goto("/");
    await page.getByRole("button", {name: "prospero@zulip.com"}).click();

    const navbar = page.getByRole("banner");
    await expect(navbar.getByRole("link", {name: "Zulip Dev"})).toBeVisible();
    await expect(page.getByRole("navigation", {name: "Channels and topics"})).toBeVisible();
    expect(await page.evaluate((key) => localStorage.getItem(key), ACCOUNT_STORAGE_KEY)).toContain(
        "prospero@zulip.com",
    );

    await page.reload();
    await expect(page.getByRole("navigation", {name: "Channels and topics"})).toBeVisible();
    await expect(page.getByRole("button", {name: "prospero@zulip.com"})).toHaveCount(0);

    await navbar.getByRole("button", {name: "Personal menu"}).click();
    await page.getByRole("menuitem", {name: "Log out"}).click();
    await expect(page.getByRole("button", {name: "prospero@zulip.com"})).toBeVisible();
    expect(await page.evaluate((key) => localStorage.getItem(key), ACCOUNT_STORAGE_KEY)).toBeNull();

    await page.reload();
    await expect(page.getByRole("button", {name: "prospero@zulip.com"})).toBeVisible();
});
