import {expect, test} from "./fixtures.ts";

// An administrator, who may manage channel folders. The test changes
// nothing.
test.use({user_email: "iago@zulip.com", viewport: {width: 1440, height: 900}});

test("a channel folder's menu opens the folder's settings", async ({page}) => {
    await page.goto("/#inbox");
    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    const folder_button = sidebar.getByRole("button", {name: "Folder actions"}).first();
    // The first page load may wait for Vite to compile the app.
    await expect(folder_button).toBeVisible({timeout: 30_000});

    await folder_button.click();
    const menu = page.getByRole("menu", {name: "Folder actions"});
    await menu.getByRole("menuitem", {name: "Manage folder"}).click();
    await expect(menu).toBeHidden();

    const dialog = page.getByRole("dialog", {name: "Manage channel folder"});
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("textbox").first()).not.toHaveValue("");
    await dialog.getByRole("button", {name: "Cancel"}).click();
    await expect(dialog).toBeHidden();
    await expect(folder_button).toBeFocused();
});
