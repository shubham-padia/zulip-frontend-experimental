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
