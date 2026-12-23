import {expect, test} from "./fixtures.ts";
import {dev_login, mark_direct_messages_as_read, send_direct_message} from "./zulip_api.ts";

test.use({user_email: "othello@zulip.com", viewport: {width: 1440, height: 900}});

// The group conversation's name, as the sidebar lists it.
const group_name = "Cordelia, Lear's daughter, Prospero from The Tempest";

test("starts a group direct message from the sidebar", async ({page}) => {
    const prospero = await dev_login("prospero@zulip.com");
    const text = `Group hello ${Date.now().toString(36)}`;

    await page.goto("/#scheduled");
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
    await expect(feed.getByText(text)).toBeVisible();
    // A long conversation is drawn in several blocks, and only the
    // first one of a day has the header.
    await expect(feed.locator(".recipient-header-dm-label").last()).toHaveText(
        "You and Cordelia, Lear's daughter, Prospero from The Tempest",
    );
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
    // The long name keeps to one line, so that the list stays short.
    const lines = await row
        .locator(".dm-name")
        .evaluate(
            (element) =>
                element.clientHeight / Number.parseFloat(getComputedStyle(element).lineHeight),
        );
    expect(Math.round(lines)).toBe(1);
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

test("zooms into all direct message conversations", async ({page, me}) => {
    const emails = [
        "ZOE@zulip.com",
        "iago@zulip.com",
        "prospero@zulip.com",
        "cordelia@zulip.com",
        "hamlet@zulip.com",
        "AARON@zulip.com",
        "polonius@zulip.com",
        "shiva@zulip.com",
        "desdemona@zulip.com",
    ];
    // More conversations than the sidebar shows without zooming in. It
    // shows more of them while they have unread messages.
    await mark_direct_messages_as_read(me);
    const users = await Promise.all(emails.map(async (email) => dev_login(email)));
    for (const user of users) {
        await send_direct_message(me, [user.user_id], `Zoom ${Date.now().toString(36)}`);
    }
    const desdemona = users.at(-1)!;

    await page.goto("/#inbox");
    await page.getByRole("button", {name: "More conversations"}).click();
    const zoomed = page.locator(".left-sidebar-zoomed");
    await expect(zoomed.getByRole("heading", {name: "All direct messages"})).toBeVisible();
    await expect(page.getByRole("heading", {name: "Pinned channels"})).toBeHidden();
    const filter = zoomed.getByRole("textbox", {name: "Filter direct messages"});
    await expect(filter).toBeFocused();
    await expect
        .poll(async () => zoomed.locator(".dm-row").count())
        .toBeGreaterThanOrEqual(emails.length);

    // The filter's arrow keys and Enter open a conversation, and the
    // list stays zoomed. "d" matches Desdemona, whom this test just
    // wrote to; the current user's name, Othello, may match no
    // conversation in the list.
    await filter.pressSequentially("d");
    await expect(zoomed.locator(".dm-item.is-highlighted")).toHaveCount(1);
    await filter.fill("desdemona");
    // The newest conversation comes first; the server may have older
    // ones of Desdemona with several people. The row's name, without
    // the unread count that other tests leave.
    const first_row = zoomed.locator(".dm-row").first();
    await expect(first_row.locator(".row-name")).toHaveText("Desdemona");
    await filter.press("ArrowDown");
    await filter.press("ArrowUp");
    await filter.press("Enter");
    await expect(page).toHaveURL(new RegExp(`#narrow/dm/${desdemona.user_id}-Desdemona$`));
    await expect(first_row).toHaveAttribute("aria-current", "page");

    await filter.press("Escape");
    await expect(filter).toHaveValue("");
    await zoomed.getByRole("button", {name: "Back"}).click();
    await expect(zoomed).toBeHidden();
    await expect(page.getByRole("button", {name: "More conversations"})).toBeFocused();
});
