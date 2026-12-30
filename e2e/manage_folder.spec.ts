import {expect, test, unique_name} from "./fixtures.ts";

// An administrator, who may manage channel folders. The tests change
// nothing that other tests see for long.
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

test("the settings show folders beside what is in them", async ({page, small_channel}) => {
    const name = unique_name("Folder ");
    await page.goto("/#organization/channel-folders");
    const folders = page.getByRole("list", {name: "Channel folders"});
    await page.getByRole("button", {name: "Create new folder"}).click();
    const dialog = page.getByRole("dialog", {name: "Create channel folder"});
    await dialog.getByRole("textbox", {name: "Channel folder name"}).fill(name);
    await dialog.getByRole("button", {name: "Create"}).click();

    // The new folder opens, and takes a channel from the list.
    const folder = folders.locator(".channel-folder-button", {hasText: name});
    await expect(folder).toHaveAttribute("aria-current", "true");
    await page.getByRole("button", {name: "Add channel"}).click();
    await page.keyboard.type(small_channel.name);
    await page.keyboard.press("Enter");
    const channel = page.locator(".folder-channel", {hasText: small_channel.name});
    await expect(channel.getByRole("button", {name: "Remove channel"})).toBeVisible();

    // It goes to the folder it is dragged onto.
    const other_folder = folders.locator(".channel-folder-button", {hasText: "Engineering"});
    await channel.dragTo(other_folder);
    await expect(channel.getByRole("button", {name: "Remove channel"})).toBeHidden();
    await other_folder.click();
    await expect(channel.getByRole("button", {name: "Remove channel"})).toBeVisible();

    await folder.click();
    await page.getByRole("button", {name: "Delete folder"}).click();
    await page
        .getByRole("dialog", {name: "Delete channel folder?"})
        .getByRole("button", {name: "Delete"})
        .click();
    await expect(folder).toBeHidden();
});
