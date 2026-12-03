import {CHANNEL, expect, test} from "./fixtures.ts";

// The test only opens menus, and changes nothing on the server.
test.use({user_email: "prospero@zulip.com", viewport: {width: 1280, height: 900}});

test("menus move with the keyboard as Zulip's do", async ({page}) => {
    await page.goto("/#inbox");
    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    const channel_item = sidebar.locator(".channel-item", {hasText: CHANNEL}).first();
    const channel_row = channel_item.locator(".channel-row");
    // The first page load may wait for Vite to compile the app.
    await expect(channel_row).toBeVisible({timeout: 30_000});

    // A menu opened with the mouse focuses its first item without
    // showing it, so the first arrow key shows that item; J and K
    // move too.
    await channel_row.hover();
    await channel_item.getByRole("button", {name: "Channel actions"}).first().click();
    const channel_menu = page.getByRole("menu", {name: CHANNEL});
    const items = channel_menu.getByRole("menuitem");
    await expect(channel_menu).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await expect(items.first()).toBeFocused();
    await expect(items.first()).toHaveCSS("box-shadow", /inset/);
    await page.keyboard.press("j");
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press("k");
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(channel_menu).toBeHidden();

    // G opens the gear menu, and the arrow keys go to the menus
    // beside it.
    await page.locator("body").click({position: {x: 640, y: 450}});
    await page.keyboard.press("g");
    const gear_menu = page.getByRole("menu", {name: "Main menu"});
    const personal_menu = page.getByRole("menu", {name: "Personal menu"});
    const help_menu = page.getByRole("menu", {name: "Help menu"});
    await expect(gear_menu).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(personal_menu).toBeVisible();
    await expect(gear_menu).toBeHidden();
    await page.keyboard.press("ArrowLeft");
    await expect(gear_menu.getByRole("menuitem").first()).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(help_menu).toBeVisible();
    await expect(help_menu.getByRole("menuitem").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(help_menu).toBeHidden();

    // The plus beside the filter browses or creates channels.
    await sidebar.getByRole("button", {name: "Browse or create channels"}).click();
    const add_menu = page.getByRole("menu", {name: "Browse or create channels"});
    await add_menu.getByRole("menuitem", {name: "Browse channels"}).click();
    await expect(page).toHaveURL(/#channels\/available$/);
});
