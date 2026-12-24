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

        // Keys such as < are not mirrored.
        await page.keyboard.press("Shift+?");
        await expect(page.locator("dialog kbd").first()).toHaveCSS("direction", "ltr");
        await page.keyboard.press("Escape");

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

test("a high contrast theme shows the current view, the selection and the focus", async ({
    page,
}) => {
    await page.emulateMedia({forcedColors: "active"});
    await page.goto("/#inbox");
    const background = async (selector: string): Promise<string> =>
        page
            .locator(selector)
            .first()
            .evaluate((element) => getComputedStyle(element).backgroundColor);
    await expect(page.locator(".view-row[aria-current='page']")).toBeVisible();
    expect(await background(".view-row[aria-current='page']")).not.toBe(
        await background(".view-row:not([aria-current])"),
    );
    // Who is active has a filled dot, and who is offline an empty ring.
    await expect(page.locator(".presence-dot-active").first()).toBeVisible();
    expect(await background(".presence-dot-active")).not.toBe(
        await background(".presence-dot-offline"),
    );
    await expect(page.locator(".presence-dot-offline").first()).toHaveCSS("box-shadow", "none");
    const filter = page.locator(".left-sidebar-filter-input");
    await filter.focus();
    await expect(filter).toHaveCSS("outline-style", "solid");
    await page.goto("/#feed");
    await expect(page.locator(".message-row-selected")).toHaveCSS("outline-style", "solid");
    // The hidden buttons of the other messages leave no empty box.
    await expect(
        page.locator(".message-row:not(.message-row-selected) .message-controls").first(),
    ).toHaveCSS("border-top-width", "0px");
    // An overlay has an edge.
    await page.goto("/#settings/preferences");
    await expect(page.getByRole("dialog")).toHaveCSS("outline-style", "solid");
    // Selects keep their arrow, and checked boxes their check mark.
    await expect(page.locator("select.field-select, select.field-input").first()).toHaveCSS(
        "background-image",
        /gradient/,
    );
    await page.goto("/#settings/notifications");
    await expect(page.locator(".field-checkbox:checked").first()).toHaveCSS(
        "background-image",
        /gradient/,
    );
    // Channel colors to choose from keep their colors.
    await page.goto("/#channels/3/Verona/personal");
    await page.getByRole("button", {name: "Change color"}).click();
    await expect(page.locator(".channel-color-tile").first()).toBeVisible();
    const colors = await page
        .locator(".channel-color-tile")
        .evaluateAll((swatches) =>
            swatches.map((swatch) => getComputedStyle(swatch).backgroundColor),
        );
    expect(new Set(colors).size).toBeGreaterThan(10);
});

test("scrolls far enough to show the whole focus ring", async ({page}) => {
    await page.goto("/#settings/preferences");
    const content = page.locator(".settings-content");
    const switches = content.getByRole("switch");
    await switches.nth(1).focus();
    // Half of the next one is in view.
    await switches.nth(2).evaluate((box) => {
        const scroller = box.closest(".settings-content");
        if (scroller === null) {
            return;
        }
        const {top, height} = box.getBoundingClientRect();
        scroller.scrollTop += top + height / 2 - scroller.getBoundingClientRect().bottom;
    });
    await page.keyboard.press("Tab");
    while (!(await switches.nth(2).evaluate((control) => control === document.activeElement))) {
        await page.keyboard.press("Tab");
    }
    const room = await switches.nth(2).evaluate((box) => {
        const scroller = box.closest(".settings-content");
        return (scroller?.getBoundingClientRect().bottom ?? 0) - box.getBoundingClientRect().bottom;
    });
    // The ring ends 4px from the control.
    expect(room).toBeGreaterThanOrEqual(4);
});
