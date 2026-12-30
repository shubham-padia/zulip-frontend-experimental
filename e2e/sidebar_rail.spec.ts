import {expect, test, unique_name} from "./fixtures.ts";
import {send_direct_message} from "./zulip_api.ts";

test.use({user_email: "hamlet@zulip.com", viewport: {width: 1280, height: 800}});

test("a hidden sidebar leaves signs, with the lists beside them", async ({page, me, othello}) => {
    await page.goto("/#recent");
    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    const signs = sidebar.locator(".sidebar-rail");
    const toggle = page.getByRole("banner").getByRole("button", {name: "Channels and topics"});
    await expect(sidebar.getByLabel("Filter left sidebar")).toBeVisible();
    await toggle.click();
    await expect(sidebar.getByLabel("Filter left sidebar")).toBeHidden();
    await expect(signs.getByRole("link", {name: "Recent"})).toHaveAttribute("aria-current", "page");

    await send_direct_message(othello, [me.user_id], unique_name("hello"));
    const direct = signs.getByRole("button", {name: "Direct"});
    await expect(direct).toContainText("Unread");

    // The mouse gets from the sign to its card.
    await direct.hover();
    const card = signs.getByRole("group", {name: "Direct"});
    const row = card.locator(`[data-dm-key="${String(othello.user_id)}"] a`);
    await row.hover();
    await expect(row).toBeVisible();
    await row.click();
    await expect(page).toHaveURL(new RegExp(`#narrow/dm/${String(othello.user_id)}-`));
    await expect(card).toBeHidden();

    // With the keyboard only.
    await signs.getByRole("button", {name: "Channels"}).focus();
    await page.keyboard.press("Enter");
    const channels = signs.getByRole("group", {name: "Channels"});
    await expect(channels.locator(".channel-row").first()).toBeFocused();
    // A press beside the rows leaves the card open.
    await channels.getByRole("heading").first().click();
    await expect(channels).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(channels.locator(".left-sidebar-row").first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(channels).toBeHidden();
    await expect(page).toHaveURL(/#narrow\/channel\//);

    await page.keyboard.press("q");
    await expect(sidebar.getByLabel("Filter left sidebar")).toBeFocused();
    await expect(signs).toBeHidden();
});
