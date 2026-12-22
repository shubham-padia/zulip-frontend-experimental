import type {Page} from "@playwright/test";

import {expect, test} from "./fixtures.ts";
import {set_default_language} from "./zulip_api.ts";

// The language test changes the user's setting, so this file has a
// user to itself while it runs, and puts the setting back.
test.use({user_email: "desdemona@zulip.com", viewport: {width: 1280, height: 900}});

async function focus_is_within(page: Page, selector: string): Promise<boolean> {
    return page.evaluate(
        (container) => document.activeElement?.closest(container) !== null,
        selector,
    );
}

test("the UI switches language live, right to left for Arabic", async ({page, me}) => {
    await set_default_language(me, "en");
    await page.goto("/#feed");
    const html = page.locator("html");
    const inbox_row = page.locator(".left-sidebar a[href$='#inbox']");
    await expect(inbox_row).toContainText("Inbox");
    await expect(html).toHaveAttribute("dir", "ltr");
    try {
        await set_default_language(me, "ar");
        await expect(html).toHaveAttribute("lang", "ar");
        await expect(html).toHaveAttribute("dir", "rtl");
        await expect(inbox_row).toContainText("الصندوق الوارد");
        // The left sidebar is on the right, as the UI is mirrored.
        const sidebar = await page.locator(".left-sidebar").boundingBox();
        expect(sidebar!.x).toBeGreaterThan(640);
        expect(
            await page.evaluate(
                () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
            ),
        ).toBe(true);

        await set_default_language(me, "de");
        await expect(html).toHaveAttribute("dir", "ltr");
        await expect(html).toHaveAttribute("lang", "de");
        await expect(inbox_row).toContainText("Eingang");
    } finally {
        await set_default_language(me, "en");
    }
    await expect(inbox_row).toContainText("Inbox");
    await expect(html).toHaveAttribute("lang", "en");
});

test("the settings overlay keeps focus in, and gives it back", async ({page}) => {
    await page.goto("/#feed");
    const personal_menu = page.getByRole("button", {name: "Personal menu"});
    await personal_menu.click();
    await page.getByRole("menuitem", {name: "Settings"}).click();
    const overlay = page.getByRole("dialog", {name: "Personal settings"});
    await expect(overlay).toBeVisible();
    for (let index = 0; index < 40; index += 1) {
        await page.keyboard.press(index % 3 === 0 ? "Shift+Tab" : "Tab");
        expect(await focus_is_within(page, ".settings-page")).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(overlay).toBeHidden();
    await expect(personal_menu).toBeFocused();
});

test("the keyboard shortcuts dialog keeps focus in", async ({page}) => {
    await page.goto("/#feed");
    await expect(page.locator(".message-feed .message-row").first()).toBeVisible();
    await page.keyboard.press("?");
    const dialog = page.getByRole("dialog", {name: "Keyboard shortcuts"});
    await expect(dialog).toBeVisible();
    for (let index = 0; index < 6; index += 1) {
        await page.keyboard.press("Tab");
        expect(await focus_is_within(page, ".info-overlay")).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
});
