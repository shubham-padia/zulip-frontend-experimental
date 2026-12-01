import {expect, test} from "./fixtures.ts";

// A user no other test file changes the sidebar settings of. The
// test puts back each setting it changes.
test.use({user_email: "imported-user@zulip.com", viewport: {width: 1440, height: 900}});

test("the left sidebar's menu collapses sections and changes settings", async ({page}) => {
    await page.goto("/#inbox");
    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    const menu_button = sidebar.getByRole("button", {name: "Show channel folders"});
    // The first page load may wait for Vite to compile the app.
    await expect(menu_button).toBeVisible({timeout: 30_000});
    const menu = page.getByRole("menu", {name: "Left sidebar options"});
    const toggles = sidebar.locator(".left-sidebar-section-toggle");

    await menu_button.click();
    await menu.getByRole("menuitem", {name: "Collapse all sections"}).click();
    await expect(menu).toBeHidden();
    await expect(toggles.first()).toHaveAttribute("aria-expanded", "false");
    await expect(sidebar.locator(".left-sidebar-section-toggle[aria-expanded='true']")).toHaveCount(
        0,
    );
    await menu_button.click();
    await menu.getByRole("menuitem", {name: "Expand all sections"}).click();
    await expect(
        sidebar.locator(".left-sidebar-section-toggle[aria-expanded='false']"),
    ).toHaveCount(0);

    // A setting changes on the server, and the menu shows it from the
    // server's event.
    await menu_button.click();
    const all_channels = menu.getByRole("menuitemradio", {name: "All channels"});
    const unmuted = menu.getByRole("menuitemradio", {name: "Unmuted channels and topics"});
    await expect(unmuted).toHaveAttribute("aria-checked", "true");
    await all_channels.click();
    await menu_button.click();
    await expect(all_channels).toHaveAttribute("aria-checked", "true");
    await unmuted.click();
    await menu_button.click();
    await expect(unmuted).toHaveAttribute("aria-checked", "true");

    const feed = menu.getByRole("menuitemradio", {name: "Channel feed"});
    const top_topic = menu.getByRole("menuitemradio", {name: "Top topic in the channel"});
    await expect(top_topic).toHaveAttribute("aria-checked", "true");
    await feed.click();
    await menu_button.click();
    await expect(feed).toHaveAttribute("aria-checked", "true");
    await top_topic.click();
    await menu_button.click();
    await expect(top_topic).toHaveAttribute("aria-checked", "true");

    const group = menu.getByRole("menuitem", {name: "Group channels by folder"});
    const ungroup = menu.getByRole("menuitem", {name: "Don't group channels by folder"});
    await ungroup.click();
    await menu_button.click();
    await group.click();
    await menu_button.click();
    await expect(ungroup).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
});
