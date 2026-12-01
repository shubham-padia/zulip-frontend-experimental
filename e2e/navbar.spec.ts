import {expect, test} from "./fixtures.ts";

test.use({user_email: "polonius@zulip.com", viewport: {width: 1440, height: 900}});

test("the sidebar buttons hide and show the sidebars, across a reload", async ({page}) => {
    await page.goto("/");
    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    const user_list = page.getByRole("complementary", {name: "Users"});
    const navbar = page.getByRole("banner");
    const left_toggle = navbar.getByRole("button", {name: "Channels and topics"});
    const right_toggle = navbar.getByRole("button", {name: "Users"});
    await expect(sidebar).toBeVisible();
    await expect(user_list).toBeVisible();

    await left_toggle.click();
    await right_toggle.click();
    await expect(sidebar).toBeHidden();
    await expect(user_list).toBeHidden();
    await expect(left_toggle).toHaveAttribute("aria-expanded", "false");

    await page.reload();
    await expect(page.locator(".message-sheet")).toBeVisible();
    await expect(sidebar).toBeHidden();
    await left_toggle.click();
    await right_toggle.click();
    await expect(sidebar).toBeVisible();
    await expect(user_list).toBeVisible();
});

test("the navbar menus work from the keyboard", async ({page}) => {
    await page.goto("/");
    const navbar = page.getByRole("banner");
    const gear = navbar.getByRole("button", {name: "Main menu"});
    await gear.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu", {name: "Main menu"});
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem", {name: "Desktop & mobile apps"})).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitem", {name: "Integrations"})).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(gear).toBeFocused();

    // Going invisible, and back, as Zulip's personal menu does.
    const personal = navbar.getByRole("button", {name: "Personal menu"});
    await personal.click();
    await page.getByRole("menuitem", {name: "Go invisible"}).click();
    await expect(personal.locator(".personal-avatar-circle-offline")).toBeAttached();
    await personal.click();
    await page.getByRole("menuitem", {name: "Turn off invisible mode"}).click();
    await expect(personal.locator(".personal-avatar-circle-active")).toBeAttached();
});
