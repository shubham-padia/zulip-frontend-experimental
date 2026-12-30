import type {Locator, Page} from "@playwright/test";

import {expect, test, unique_name} from "./fixtures.ts";

// The organization's settings that the web app's admin,
// custom-profile, realm-linkifier, realm-playground and
// user-deactivation end-to-end tests change, against a real server.

test.use({user_email: "desdemona@zulip.com", viewport: {width: 1440, height: 900}});

async function open_section(page: Page, section: string): Promise<Locator> {
    await page.goto(`/#organization/${section}`);
    const settings = page.locator(".settings-overlay");
    await expect(settings).toBeVisible();
    return settings;
}

// Presses an item of the menu at the end of a row.
async function choose_in_menu(row: Locator, name: string): Promise<void> {
    await row.getByRole("button", {name: "Actions"}).click();
    await row.getByRole("menuitem", {name}).click();
}

test("adds, edits and deletes a linkifier, and shows the server's errors", async ({page}) => {
    const settings = await open_section(page, "linkifier-settings");
    const name = unique_name("e2e");
    const row = settings.locator("tr[data-linkifier-id]", {hasText: name});
    const dialog = settings.locator(".settings-dialog");

    await settings.getByRole("button", {name: "Add linkifier"}).click();
    await dialog.getByRole("textbox", {name: "Pattern"}).fill(`${name}(foo`);
    await dialog
        .getByRole("textbox", {name: "URL template", exact: true})
        .fill("https://trac.example.com/ticket/{id}");
    await dialog.getByRole("button", {name: "Add", exact: true}).click();
    await expect(dialog.getByRole("alert").first()).toContainText("Bad regular expression");

    await dialog.getByRole("textbox", {name: "Pattern"}).fill(`${name}#(?P<id>[0-9]+)`);
    await dialog.getByRole("button", {name: "Add", exact: true}).click();
    await expect(dialog).toBeHidden();
    await expect(settings.getByRole("status")).toHaveText("Custom linkifier added!");
    await expect(row).toContainText("https://trac.example.com/ticket/{id}");

    await choose_in_menu(row, "Edit");
    const url_template = dialog.getByRole("textbox", {name: "URL template", exact: true});
    await url_template.fill("{id");
    await dialog.getByRole("button", {name: "Save changes"}).click();
    await expect(dialog.getByRole("alert").first()).toContainText("Invalid URL template.");
    await url_template.fill("https://trac.example.com/commit/{id}");
    await dialog.getByRole("button", {name: "Save changes"}).click();
    await expect(dialog).toBeHidden();
    await expect(row).toContainText("https://trac.example.com/commit/{id}");

    await choose_in_menu(row, "Delete");
    await dialog.getByRole("button", {name: "Confirm"}).click();
    await expect(row).toHaveCount(0);
});

test("adds and deletes a code playground, and shows the server's errors", async ({page}) => {
    const settings = await open_section(page, "playground-settings");
    const name = unique_name("Python playground ");
    const form = settings.locator(".playground-add-form");
    const language = form.getByRole("combobox", {name: "Language"});
    const url_template = form.getByRole("textbox", {name: "URL template"});
    const submit = form.getByRole("button", {name: "Add code playground"});

    await language.fill("Python");
    await settings.getByRole("option").first().click();
    await expect(language).toHaveValue("Python");
    await form.getByRole("textbox", {name: "Name"}).fill(name);
    await url_template.fill("not_a_url_template{");
    await submit.click();
    await expect(form.getByRole("status")).toHaveText("Failed: Invalid URL template.");

    await url_template.fill("https://python.example.com?code={code}");
    await language.fill("py!@%&");
    await submit.click();
    await expect(form.getByRole("status")).toHaveText("Failed: Invalid character in language: !");

    await language.fill("Python");
    await settings.getByRole("option").first().click();
    await submit.click();
    await expect(form.getByRole("status")).toHaveText("Custom playground added!");
    const row = settings.locator("tr[data-playground-id]", {hasText: name});
    await expect(row).toContainText("https://python.example.com?code={code}");

    await row.getByRole("button", {name: "Delete"}).click();
    await settings.locator(".settings-dialog").getByRole("button", {name: "Confirm"}).click();
    await expect(row).toHaveCount(0);
});

test("adds, edits and deletes a custom profile field", async ({page}) => {
    const settings = await open_section(page, "profile-field-settings");
    const name = unique_name("Teams ");
    const dialog = settings.locator(".settings-dialog");
    const row = settings.getByRole("row", {name: new RegExp(name)});

    await settings.getByRole("button", {name: "Add a new profile field"}).click();
    await expect(dialog).toContainText("Add a new custom profile field");
    await dialog.getByRole("textbox", {name: "Label"}).fill(name);
    await dialog.getByRole("button", {name: "Add", exact: true}).click();
    await expect(dialog).toBeHidden();
    await expect(row).toContainText("Short text");

    await row.getByRole("button", {name: "Edit"}).click();
    await expect(dialog).toContainText("Edit custom profile field");
    await dialog.getByRole("textbox", {name: "Label"}).fill(`${name} renamed`);
    await dialog.getByRole("button", {name: "Save changes"}).click();
    await expect(dialog).toBeHidden();
    await expect(row).toContainText(`${name} renamed`);

    await row.getByRole("button", {name: "Delete"}).click();
    await expect(dialog).toContainText("Delete custom profile field?");
    await dialog.getByRole("button", {name: "Delete"}).click();
    await expect(row).toHaveCount(0);
    await expect(settings.getByRole("status")).toHaveText("Saved");
});

test("keeps a profile field named with one long word in its card", async ({page}) => {
    const settings = await open_section(page, "profile-field-settings");
    const dialog = settings.locator(".settings-dialog");
    const name = unique_name("M".repeat(20));
    await settings.getByRole("button", {name: "Add a new profile field"}).click();
    await dialog.getByRole("textbox", {name: "Label"}).fill(name);
    await dialog.getByRole("textbox", {name: "Hint"}).fill("M".repeat(80));
    await dialog.getByRole("button", {name: "Add", exact: true}).click();
    await expect(dialog).toBeHidden();

    await page.setViewportSize({width: 390, height: 750});
    await page.goto("/#settings/profile");
    const field = settings.locator(".profile-custom-field", {hasText: name});
    await expect(field).toBeVisible();
    expect(await field.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);

    await page.setViewportSize({width: 1440, height: 900});
    await page.goto("/#organization/profile-field-settings");
    const row = settings.getByRole("row", {name: new RegExp(name)});
    await row.getByRole("button", {name: "Delete"}).click();
    await dialog.getByRole("button", {name: "Delete"}).click();
    await expect(row).toHaveCount(0);
});

test("shows the open page in the menu of a low window", async ({page}) => {
    await page.setViewportSize({width: 1300, height: 420});
    const settings = await open_section(page, "data-exports-admin");
    const current = settings.locator(".settings-nav [aria-current='page']");
    await expect(current).toHaveText("Data exports");
    await expect(current).toBeInViewport({ratio: 1});
    await page.goto("/#organization/organization-profile");
    await expect(current).toHaveText("Organization profile");
    await expect(current).toBeInViewport({ratio: 1});
});

test("adds several custom emoji at once, and removes them together", async ({page}) => {
    const settings = await open_section(page, "emoji-settings");
    const names = [unique_name("e2e logo "), unique_name("e2e sign ")];
    const tiles = names.map((name) =>
        settings.locator(`[data-emoji-name="${name.replaceAll(" ", "_")}"]`),
    );
    const png = await page.screenshot({clip: {x: 0, y: 0, width: 64, height: 64}});

    const file_chooser = page.waitForEvent("filechooser");
    await settings.getByRole("button", {name: "Add a new emoji"}).click();
    await (
        await file_chooser
    ).setFiles(names.map((name) => ({name: `${name}.png`, mimeType: "image/png", buffer: png})));
    const dialog = page.getByRole("dialog", {name: "2 new emoji"});
    await expect(dialog.getByText("Free")).toHaveCount(2);
    await dialog.getByRole("button", {name: "Add 2"}).click();
    await expect(dialog).toBeHidden();

    for (const tile of tiles) {
        await tile.click();
    }
    await settings.getByRole("button", {name: "Remove 2"}).click();
    for (const tile of tiles) {
        await expect(tile).toHaveCount(0);
    }
    await expect(settings.getByRole("button", {name: "Choose several"})).toBeFocused();
});

test("chooses the channel for announcements of new channels", async ({page}) => {
    const settings = await open_section(page, "organization-settings");
    const section = settings.locator(".settings-subsection", {
        hasText: "Automated messages and emails",
    });
    const channel = section.locator("#id_realm_new_stream_announcements_stream_id");
    const save = section.getByRole("button", {name: "Save changes"});
    const old_name = (await channel.textContent()) ?? "";

    async function choose(filter: string, name: string): Promise<void> {
        await channel.click();
        await page.keyboard.type(filter);
        await page.getByRole("option", {name: name.replace("#", ""), exact: true}).click();
        await expect(channel).toHaveText(name);
        await save.click();
        await expect(section).toContainText("Saved");
        await expect(save).toBeHidden();
    }

    await choose("rome", "Rome");
    await choose(old_name.replace("#", ""), old_name);
});

test("deactivates a bot and reactivates it", async ({page}) => {
    const settings = await open_section(page, "bots");
    const dialog = settings.locator(".settings-dialog");
    const name = "Zulip Default Bot";
    const row = settings.getByRole("row", {name: new RegExp(name)});
    const details = settings.locator(".settings-bot-details-row");

    await row.getByRole("button", {name, expanded: false}).click();
    await details.getByRole("button", {name: "Deactivate"}).click();
    await expect(dialog).toContainText(`Deactivate ${name}?`);
    await dialog.getByRole("button", {name: "Deactivate"}).click();
    // Zulip's server can take over 5 seconds for this.
    await expect(dialog).toBeHidden({timeout: 15_000});
    await expect(details.getByRole("button", {name: "Reactivate"})).toBeVisible();

    await details.getByRole("button", {name: "Reactivate"}).click();
    await expect(dialog).toContainText(`Reactivate ${name}`);
    await dialog.getByRole("button", {name: "Confirm"}).click();
    await expect(dialog).toBeHidden();
    await expect(details.getByRole("button", {name: "Deactivate"})).toBeVisible();
});

test("deactivates a user and reactivates them", async ({page, new_user}) => {
    const settings = await open_section(page, "users");
    const dialog = settings.locator(".settings-dialog");
    const name = new_user.full_name;
    const row = settings.getByRole("row", {name: new_user.email});

    async function choose_action(label: string): Promise<void> {
        await row.getByRole("button", {name: "Actions"}).click();
        await page.getByRole("menuitem", {name: label}).click();
    }

    await settings.getByRole("textbox", {name: "Filter users"}).fill(new_user.email);
    await choose_action("Deactivate user");
    await expect(dialog).toContainText(`Deactivate ${name}?`);
    await dialog.getByRole("button", {name: "Deactivate"}).click();
    await expect(dialog).toBeHidden();

    // The row stays, so that a mistake can be undone at once.
    await choose_action("Reactivate user");
    await expect(dialog).toContainText(`Reactivate ${name}`);
    await dialog.getByRole("button", {name: "Confirm"}).click();
    await expect(dialog).toBeHidden();

    await choose_action("Deactivate user");
    await dialog.getByRole("button", {name: "Deactivate"}).click();
    await expect(dialog).toBeHidden();

    await page.goto("/#organization/users/deactivated");
    await settings.getByRole("textbox", {name: "Filter deactivated users"}).fill(new_user.email);
    await choose_action("Reactivate user");
    await dialog.getByRole("button", {name: "Confirm"}).click();
    await expect(dialog).toBeHidden();

    await page.goto("/#organization/users/active");
    await settings.getByRole("textbox", {name: "Filter users"}).fill(new_user.email);
    await expect(row).toBeVisible();
});
