import {CHANNEL, expect, test, unique_topic} from "./fixtures.ts";
import {create_channel_draft, get_channel_id, send_direct_message} from "./zulip_api.ts";

// A user no other test file logs in as, since these menus change the
// user's settings and read state.
test.use({user_email: "imported-user@zulip.com", viewport: {width: 1440, height: 900}});

test("the left sidebar views' menus change settings, mark read and delete drafts", async ({
    page,
    me,
    othello,
}) => {
    await send_direct_message(othello, [me.user_id], "An unread message for the view menus.");
    await page.goto("/#inbox");
    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    const inbox_row = sidebar.locator(".view-item[data-view='inbox']");
    const inbox_count = inbox_row.locator(".unread-count");
    // The first page load may wait for Vite to compile the app.
    await expect(inbox_row).toBeVisible({timeout: 30_000});
    await expect(inbox_count).not.toHaveText("");

    // The home view's menu hides and shows its unread count.
    await inbox_row.hover();
    await inbox_row.getByRole("button", {name: "Inbox options"}).click();
    const menu = page.getByRole("menu", {name: "Inbox options"});
    await expect(menu.getByRole("menuitem", {name: "Mark messages as read"})).toBeFocused();
    await menu.getByRole("menuitem", {name: "Hide unread counter"}).click();
    await expect(inbox_count).toHaveText("");
    await inbox_row.getByRole("button", {name: "Inbox options"}).click();
    await menu.getByRole("menuitem", {name: "Show unread counter"}).click();
    await expect(inbox_count).not.toHaveText("");

    // Another view becomes the home view, and back.
    const recent_row = sidebar.locator(".view-item[data-view='recent']");
    await recent_row.hover();
    await recent_row.getByRole("button", {name: "Recent conversations options"}).click();
    await page
        .getByRole("menu", {name: "Recent conversations options"})
        .getByRole("menuitem", {name: "Make recent conversations my home view"})
        .click();
    await expect(recent_row.locator(".unread-count")).not.toHaveText("");
    await expect(inbox_count).toHaveText("");
    await recent_row.hover();
    await recent_row.getByRole("button", {name: "Recent conversations options"}).click();
    await expect(page.getByRole("menuitem", {name: "Hide unread counter"})).toBeVisible();
    await page.keyboard.press("Escape");
    await inbox_row.hover();
    await inbox_row.getByRole("button", {name: "Inbox options"}).click();
    await menu.getByRole("menuitem", {name: "Make inbox my home view"}).click();
    await expect(inbox_count).not.toHaveText("");

    // Marking all messages as read asks which ones first.
    await inbox_row.hover();
    await inbox_row.getByRole("button", {name: "Inbox options"}).click();
    await menu.getByRole("menuitem", {name: "Mark messages as read"}).click();
    const dialog = page.getByRole("dialog", {name: "Choose messages to mark as read"});
    await expect(dialog).toBeVisible();
    await dialog.getByRole("combobox").selectOption("all_messages");
    await expect(dialog).toContainText("will be marked as read.");
    await dialog.getByRole("button", {name: "Confirm"}).click();
    await expect(dialog).toBeHidden();
    await expect(inbox_count).toHaveText("");

    // The less used views wait behind a row.
    await sidebar.getByRole("button", {name: "More views"}).click();

    // The starred messages' menu shows and hides their count.
    const starred_row = sidebar.locator(".view-item[data-view='starred']");
    await starred_row.hover();
    await starred_row.getByRole("button", {name: "Starred messages options"}).click();
    const starred_menu = page.getByRole("menu", {name: "Starred messages options"});
    const hide = starred_menu.getByRole("menuitem", {name: "Hide starred message count"});
    const show = starred_menu.getByRole("menuitem", {name: "Show starred message count"});
    await expect(hide.or(show)).toBeVisible();
    const was_shown = await hide.isVisible();
    await (was_shown ? hide : show).click();
    await starred_row.hover();
    await starred_row.getByRole("button", {name: "Starred messages options"}).click();
    await expect(was_shown ? show : hide).toBeVisible();
    await (was_shown ? show : hide).click();

    // A draft from another client brings the drafts' menu, which
    // deletes all drafts after asking.
    const channel_id = await get_channel_id(othello, CHANNEL);
    await create_channel_draft(me, {stream_id: channel_id, topic: unique_topic("views")}, "Hi");
    const drafts_row = sidebar.locator(".view-item[data-view='drafts']");
    await expect(drafts_row.locator(".unread-count")).not.toHaveText("");
    await drafts_row.hover();
    await drafts_row.getByRole("button", {name: "Drafts options"}).click();
    await page.getByRole("menuitem", {name: "Delete all drafts"}).click();
    const delete_dialog = page.getByRole("dialog", {name: "Delete all drafts"});
    await delete_dialog.getByRole("button", {name: "Delete"}).click();
    await expect(delete_dialog).toBeHidden();
    await expect(drafts_row.locator(".unread-count")).toHaveText("");
    // Without drafts, the menu only moves the view.
    await drafts_row.hover();
    await drafts_row.getByRole("button", {name: "Drafts options"}).click();
    await expect(page.getByRole("menuitem", {name: "Move to other views"})).toBeVisible();
    await expect(page.getByRole("menuitem", {name: "Delete all drafts"})).toHaveCount(0);
});
