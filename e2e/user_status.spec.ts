import {expect, test} from "./fixtures.ts";
import {set_user_status} from "./zulip_api.ts";

test.use({user_email: "polonius@zulip.com", viewport: {width: 1440, height: 900}});

test.afterEach(async ({me}) => {
    await set_user_status(me, {status_text: "", emoji_name: ""});
});

test("sets, shows and clears the user's status", async ({page, me}) => {
    // A run that stopped early would leave its status behind.
    await set_user_status(me, {status_text: "", emoji_name: ""});
    await page.goto("/#feed");
    const personal = page.getByRole("banner").getByRole("button", {name: "Personal menu"});
    const menu = page.getByRole("menu", {name: "Personal menu"});

    await personal.click();
    await menu.getByRole("menuitem", {name: "Set status"}).click();
    const dialog = page.getByRole("dialog", {name: "Set status"});
    await expect(dialog).toBeVisible();
    const input = dialog.getByRole("textbox", {name: "Your status"});
    await expect(input).toBeFocused();
    const save = dialog.getByRole("button", {name: "Save"});
    await expect(save).toBeDisabled();

    await dialog.getByRole("button", {name: "In a meeting"}).click();
    await expect(input).toHaveValue("In a meeting");
    // The emoji shows as the image from the user's emoji set.
    await expect(
        dialog.getByRole("button", {name: "Select emoji"}).locator("img.emoji-glyph"),
    ).toHaveAttribute("src", /\/1f4c5\.png$/);
    await save.click();
    await expect(dialog).toBeHidden();

    await personal.click();
    await expect(menu.locator(".personal-menu-status")).toHaveText("In a meeting");
    await expect(menu.locator(".personal-menu-status .user-status-emoji")).toHaveAttribute(
        "data-tooltip",
        ":calendar:",
    );
    await expect(menu.getByRole("menuitem", {name: "Edit status"})).toBeVisible();
    await page.keyboard.press("Escape");

    // Shift+Y opens the dialog with the status, and an emoji from the
    // picker replaces its emoji.
    await page.locator(".message-sheet").click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Shift+Y");
    await expect(dialog).toBeVisible();
    await expect(input).toHaveValue("In a meeting");
    await dialog.getByRole("button", {name: "Select emoji"}).click();
    const picker = dialog.getByRole("dialog", {name: "Emoji picker"});
    await expect(picker.getByRole("textbox", {name: "Filter emoji"})).toBeFocused();
    // Escape closes only the picker.
    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", {name: "Select emoji"}).click();
    await picker.getByRole("textbox", {name: "Filter emoji"}).fill("octopus");
    await picker.getByRole("button", {name: "octopus"}).click();
    await expect(picker).toBeHidden();
    await expect(
        dialog.getByRole("button", {name: "Select emoji"}).locator("img.emoji-glyph"),
    ).toHaveAttribute("src", /\/1f419\.png$/);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // A status set elsewhere shows at once.
    await set_user_status(me, {status_text: "Vacationing", emoji_name: "palm_tree"});
    await personal.click();
    await expect(menu.locator(".personal-menu-status")).toHaveText("Vacationing");
    await expect(menu.locator(".personal-menu-status .user-status-emoji")).toHaveAttribute(
        "data-tooltip",
        ":palm_tree:",
    );

    await menu.getByRole("menuitem", {name: "Clear status"}).click();
    await personal.click();
    await expect(menu.locator(".personal-menu-status")).toHaveCount(0);
    await expect(menu.getByRole("menuitem", {name: "Set status"})).toBeVisible();
});
