import {expect, test} from "./fixtures.ts";
import {dev_login, send_direct_message} from "./zulip_api.ts";

test.use({user_email: "othello@zulip.com", viewport: {width: 1440, height: 900}});

// The group conversation's name, as the sidebar lists it.
const group_name = "Cordelia, Lear's daughter, Prospero from The Tempest";

test("starts a group direct message from the sidebar", async ({page}) => {
    const prospero = await dev_login("prospero@zulip.com");
    const text = `Group hello ${Date.now().toString(36)}`;

    await page.goto("/#drafts");
    const dm_section = page.locator(".left-sidebar-section", {
        has: page.getByRole("heading", {name: "Direct messages"}),
    });
    // A view without a compose box composes in the direct message
    // feed.
    await dm_section.getByRole("button", {name: "Start a new DM"}).click();
    await expect(page).toHaveURL(/#narrow\/is\/dm$/);
    await expect(dm_section.getByRole("link", {name: "Direct message feed"})).toHaveAttribute(
        "aria-current",
        "page",
    );
    const recipients = page.getByRole("combobox", {name: "Add recipients"});
    await expect(recipients).toBeFocused();

    // One recipient from the suggestions, one pasted by user id.
    await recipients.pressSequentially("Cordelia");
    await expect(page.getByRole("option", {name: /Cordelia/})).toBeVisible();
    await recipients.press("Enter");
    await page.evaluate((user_id) => {
        const data = new DataTransfer();
        data.setData("text/plain", String(user_id));
        document
            .querySelector(".dm-recipient-input")
            ?.dispatchEvent(new ClipboardEvent("paste", {clipboardData: data, bubbles: true}));
    }, prospero.user_id);
    const pills = page.getByRole("list", {name: "Recipients"}).getByRole("listitem");
    await expect(pills).toHaveText(["Cordelia, Lear's daughter", "Prospero from The Tempest"]);

    const textarea = page.getByRole("textbox", {name: "Message"});
    await textarea.fill(text);
    await page.getByRole("button", {name: "Send", exact: true}).click();
    await expect(textarea).toHaveValue("");

    // The new conversation is in the sidebar, and its row opens it.
    await dm_section.locator(".dm-row", {hasText: group_name}).click();
    await expect(page).toHaveURL(/#narrow\/dm\/[\d,]+-group$/);
    const feed = page.locator(".message-feed");
    await expect(
        feed.locator(".recipient-block", {hasText: text}).locator(".recipient-header-dm-label"),
    ).toHaveText("You and Cordelia, Lear's daughter, Prospero from The Tempest");
});

test("follows a group direct message conversation", async ({page, me}) => {
    const cordelia = await dev_login("cordelia@zulip.com");
    const prospero = await dev_login("prospero@zulip.com");
    const text = `Group start ${Date.now().toString(36)}`;
    await send_direct_message(me, [cordelia.user_id, prospero.user_id], text);

    const ids = [cordelia.user_id, prospero.user_id].toSorted((a, b) => a - b).join(",");
    await page.goto(`/#narrow/dm/${ids}-group`);
    const row = page.locator(".dm-row", {hasText: group_name});
    await expect(row).toHaveAttribute("aria-current", "page");
    await expect(page.locator(".narrow-title-name")).toContainText("Prospero from The Tempest");
    const feed = page.locator(".message-feed");
    await expect(feed.locator(".message-row", {hasText: text})).toBeVisible();

    // A reply arrives live.
    const reply = `Group reply ${Date.now().toString(36)}`;
    await send_direct_message(cordelia, [prospero.user_id, me.user_id], reply);
    await expect(feed.locator(".message-row", {hasText: reply})).toBeVisible();

    // Shift+P, outside a text field, goes to the feed of all direct
    // messages.
    await page.evaluate(() => {
        if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
        }
    });
    await page.keyboard.press("Shift+P");
    await expect(page).toHaveURL(/#narrow\/is\/dm$/);
});
