import {expect, test} from "./fixtures.ts";

test.use({user_email: "cordelia@zulip.com"});

test.describe("tooltips", () => {
    test("controls show Frosted's tooltip pill, not the browser's", async ({page}) => {
        await page.goto("/#feed");
        const navbar = page.getByRole("banner");
        const toggle = navbar.getByRole("button", {name: "Channels and topics"});
        await expect(toggle).toBeVisible();

        // No control leans on the browser's own title tooltip. The
        // server gives one to links in messages, which other tests send.
        await expect(page.locator(":is(button, a)[title]:not(.rendered-markdown *)")).toHaveCount(
            0,
        );

        await toggle.hover();
        const tooltip = page.getByRole("tooltip");
        await expect(tooltip).toHaveText("Hide left sidebar");

        // Frosted's #tip: a dark pill below the control, with no arrow.
        const style = await tooltip.evaluate((element) => {
            const computed = getComputedStyle(element);
            return {
                font_size: computed.fontSize,
                font_weight: computed.fontWeight,
                radius: computed.borderTopLeftRadius,
                padding: `${computed.paddingTop} ${computed.paddingLeft}`,
                color: computed.color,
            };
        });
        expect(style).toEqual({
            font_size: "12px",
            font_weight: "500",
            radius: "6px",
            padding: "4px 7px",
            color: "rgb(255, 255, 255)",
        });
        // It rises into place as it fades in.
        await expect(async () => {
            const tooltip_box = await tooltip.boundingBox();
            const toggle_box = await toggle.boundingBox();
            expect(tooltip_box!.y).toBeCloseTo(toggle_box!.y + toggle_box!.height + 6, 0);
        }).toPass({timeout: 5000});

        // Leaving the control hides it; a press on the next one too,
        // and a menu that opens keeps its button's tooltip away.
        await page.mouse.move(0, 400);
        await expect(tooltip).toHaveCount(0);
        const gear = navbar.getByRole("button", {name: "Main menu"});
        await gear.hover();
        await expect(tooltip).toHaveText("Main menuG");
        await expect(tooltip.locator(".tooltip-hotkey")).toHaveText("G");
        await gear.click();
        await expect(tooltip).toHaveCount(0);
        await expect(page.getByRole("menu", {name: "Main menu"})).toBeVisible();
        await gear.hover({position: {x: 4, y: 4}});
        await page.waitForTimeout(600);
        await expect(tooltip).toHaveCount(0);
        await page.keyboard.press("Escape");

        // Shortcuts work while a tooltip shows.
        await page.mouse.move(0, 400);
        await toggle.hover();
        await expect(tooltip).toHaveText("Hide left sidebar");
        await page.keyboard.press("t");
        await expect(page).toHaveURL(/#recent$/);

        // Keyboard focus shows it at once.
        await page.mouse.move(0, 400);
        await toggle.focus();
        await page.keyboard.press("Tab");
        await page.keyboard.press("Shift+Tab");
        await expect(toggle).toBeFocused();
        // The home link's tooltip fades out first.
        await expect(tooltip).toHaveCount(1);
        await expect(tooltip).toHaveText("Hide left sidebar");
    });

    test("a menu's button shows its tooltip once Escape closes the menu", async ({page}) => {
        await page.goto("/#feed");
        const gear = page.getByRole("banner").getByRole("button", {name: "Main menu"});
        const menu = page.getByRole("menu", {name: "Main menu"});
        await gear.focus();
        await page.keyboard.press("Enter");
        await expect(menu).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(menu).toBeHidden();
        await expect(gear).toBeFocused();
        await expect(page.getByRole("tooltip")).toBeVisible();
    });
});
