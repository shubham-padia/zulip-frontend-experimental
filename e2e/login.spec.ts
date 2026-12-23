import type {Page} from "@playwright/test";

import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {dev_login, send_channel_message, upload_image} from "./zulip_api.ts";

// "/" shows a signed-out browser the organization's web-public
// channels.
async function open_login_page(page: Page): Promise<void> {
    await page.goto("/");
    await page.getByRole("banner").getByRole("button", {name: "Log in"}).click();
}

test("dev login is kept across a reload, and logging out clears it", async ({page}) => {
    await open_login_page(page);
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
    await expect(navbar.getByRole("button", {name: "Log in"})).toBeVisible();
    await expect(navbar.getByRole("button", {name: "Personal menu"})).toHaveCount(0);
});

test("logging in as someone else in another tab moves this one too", async ({page, context}) => {
    await open_login_page(page);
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

test("an open picture goes away when another tab logs out", async ({page, context}) => {
    await open_login_page(page);
    const png = await page.screenshot({clip: {x: 0, y: 0, width: 300, height: 200}});
    await page.getByRole("button", {name: "prospero@zulip.com"}).click();
    await expect(page.getByRole("navigation", {name: "Channels and topics"})).toBeVisible();

    const prospero = await dev_login("prospero@zulip.com");
    const topic = unique_topic("picture");
    const picture = await upload_image(prospero, new Uint8Array(png));
    await send_channel_message(prospero, {channel: CHANNEL, topic}, picture);
    await open_topic(page, prospero, topic);
    await page.locator(".message-media-preview-image img").click();
    const viewer = page.getByRole("dialog");
    await expect(viewer).toBeVisible();

    const other_page = await context.newPage();
    await other_page.goto("/");
    await other_page.getByRole("banner").getByRole("button", {name: "Personal menu"}).click();
    await other_page.getByRole("menuitem", {name: "Log out"}).click();
    await expect(page.getByRole("button", {name: "aaron@zulip.com"})).toBeVisible();
    await expect(viewer).toHaveCount(0);
});

test("the normal login page shows why the server refuses a password", async ({page}) => {
    await open_login_page(page);
    await page.getByRole("button", {name: "Go to the normal login page"}).click();
    await page.getByRole("textbox", {name: "Email"}).fill("nobody@zulip.com");
    await page.getByRole("textbox", {name: "Password"}).fill("wrong password");
    await page.getByRole("button", {name: "Log in", exact: true}).click();
    await expect(page.getByRole("alert")).toHaveText("Incorrect email or password.");
});
