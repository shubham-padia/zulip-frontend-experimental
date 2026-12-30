import {readFile} from "node:fs/promises";

import {expect, test} from "./fixtures.ts";
import {dev_login_cookies} from "./zulip_api.ts";

// The user's own settings that the web app's settings end-to-end test
// changes, against a real server.

test.use({user_email: "prospero@zulip.com", viewport: {width: 1440, height: 900}});

test("adds an alert word once, and removes it", async ({page}) => {
    await page.goto("/#settings/alert-words");
    const settings = page.locator(".settings-overlay");
    const dialog = settings.locator(".settings-dialog");
    const word = `e2e${Date.now().toString(36)}`;
    const row = settings.getByRole("row", {name: new RegExp(word)});

    await settings.getByRole("button", {name: "Add alert word"}).click();
    await dialog.getByRole("textbox", {name: "Alert word"}).fill(word);
    await dialog.getByRole("button", {name: "Add", exact: true}).click();
    await expect(dialog).toBeHidden();
    await expect(row).toBeVisible();

    await settings.getByRole("button", {name: "Add alert word"}).click();
    await dialog.getByRole("textbox", {name: "Alert word"}).fill(word.toUpperCase());
    await dialog.getByRole("button", {name: "Add", exact: true}).click();
    await expect(dialog.getByRole("alert")).toHaveText("Alert word already exists!");
    await dialog.getByRole("button", {name: "Cancel"}).click();
    await expect(dialog).toBeHidden();

    await row.getByRole("button", {name: "Delete"}).click();
    await expect(row).toHaveCount(0);
    await expect(settings.getByText(`Alert word ${word} removed successfully!`)).toBeVisible();
});

test("adds a bot, whose zuliprc and botserverrc have its key", async ({page}) => {
    await page.goto("/#organization/bots/your-bots");
    const settings = page.locator(".settings-overlay");
    const dialog = settings.locator(".settings-dialog");
    const short_name = `e2e-${Date.now().toString(36)}`;
    const name = `Bot ${short_name}`;
    const row = settings.getByRole("row", {name: new RegExp(name)});

    await settings.getByRole("button", {name: "Add a new bot"}).click();
    await dialog.getByRole("combobox", {name: "Bot type"}).selectOption("Outgoing webhook");
    await dialog.getByRole("textbox", {name: "Name", exact: true}).fill(name);
    await dialog.getByRole("textbox", {name: /^Bot email/}).fill(short_name);
    await dialog
        .getByRole("textbox", {name: "Endpoint URL"})
        .fill("http://hostname.example.com/bots/followup");
    await dialog.getByRole("button", {name: "Add", exact: true}).click();
    await expect(dialog).toBeHidden();
    await expect(row).toBeVisible();

    const zuliprc = page.waitForEvent("download");
    const details = settings.locator(".settings-bot-details-row");
    await row.getByRole("button", {name, expanded: false}).click();
    await details.getByRole("button", {name: "Edit"}).click();
    const profile = page.locator("dialog.user-profile");
    await profile.getByRole("button", {name: "Download zuliprc"}).click();
    expect(await readFile(await (await zuliprc).path(), "utf8")).toMatch(
        /^\[api\]\nemail=.+\nkey=.+\nsite=.+\ntoken=.+\n$/,
    );
    await page.keyboard.press("Escape");
    await expect(profile).toBeHidden();
    const botserverrc = page.waitForEvent("download");
    await settings.getByRole("button", {name: "Download botserverrc"}).click();
    expect(await readFile(await (await botserverrc).path(), "utf8")).toContain(
        `email=${short_name}-bot@`,
    );

    await details.getByRole("button", {name: "New key"}).click();
    await details.getByRole("button", {name: "Generate new key"}).click();
    await details.getByRole("button", {name: "Show API key"}).click();
    await expect(details.locator("code")).toHaveText(/^\w{32}$/);

    await details.getByRole("button", {name: "Deactivate"}).click();
    await dialog.getByRole("button", {name: "Deactivate"}).click();
    await expect(dialog).toBeHidden();
});

test("changes the user's name, and says so", async ({page, me}) => {
    await page.goto("/#settings/profile");
    const settings = page.locator(".settings-overlay");
    const name = settings.getByRole("textbox", {name: "Name", exact: true});
    await expect(name).toHaveValue(me.full_name);
    // "Saved" may still be there from the change before, so wait for
    // the server's answer, or the test ends with the other name.
    const save = async (full_name: string): Promise<void> => {
        const saved = page.waitForResponse(
            (response) =>
                response.request().method() === "PATCH" &&
                new URL(response.url()).pathname.endsWith("/settings"),
        );
        await name.fill(full_name);
        await name.blur();
        expect((await saved).ok()).toBe(true);
        await expect(settings.getByRole("status").first()).toHaveText("Saved");
    };
    try {
        await save(`${me.full_name} II`);
    } finally {
        await save(me.full_name);
    }
});

test("changes the language, and keeps it after a reload", async ({page, new_user}) => {
    await page.context().addCookies(await dev_login_cookies(new_user.email));
    await page.goto("/#settings/preferences");
    const html = page.locator("html");

    await page.getByLabel("Language", {exact: true}).click();
    await page.getByRole("option", {name: "中文（简体）"}).click();
    await expect(html).toHaveAttribute("lang", "zh-Hans");
    await page.reload();
    await expect(html).toHaveAttribute("lang", "zh-Hans");
    await expect(page.locator(".settings-overlay")).toContainText("中文（简体）");
});
