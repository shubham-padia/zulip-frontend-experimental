import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {get_channel_id, send_channel_message} from "./zulip_api.ts";

test.use({user_email: "hamlet@zulip.com", viewport: {width: 1280, height: 900}});

test("keyboard shortcuts select, reply, narrow and show help", async ({page, me, othello}) => {
    const topic = unique_topic("hotkeys");
    // Array.fromAsync sends them one at a time, in order.
    const ids = await Array.fromAsync(
        ["First hotkey message.", "Second hotkey message.", "Third."],
        async (content) => send_channel_message(othello, {channel: CHANNEL, topic}, content),
    );
    await open_topic(page, me, topic);
    const feed = page.locator(".message-feed");
    const selected = feed.locator(".message-row-selected");
    const row = (id: number): ReturnType<typeof feed.locator> =>
        feed.locator(`.message-row[data-message-id="${id}"]`);

    // The first unread message starts selected; j, k and the arrow
    // keys move.
    await expect(selected).toHaveAttribute("data-message-id", String(ids[0]));
    await page.keyboard.press("j");
    await expect(selected).toHaveAttribute("data-message-id", String(ids[1]));
    await page.keyboard.press("ArrowDown");
    await expect(selected).toHaveAttribute("data-message-id", String(ids[2]));
    await page.keyboard.press("k");
    await expect(selected).toHaveAttribute("data-message-id", String(ids[1]));
    await page.keyboard.press("ArrowUp");
    await expect(selected).toHaveAttribute("data-message-id", String(ids[0]));
    await page.keyboard.press("End");
    await expect(selected).toHaveAttribute("data-message-id", String(ids[2]));
    await expect(selected).toHaveCount(1);

    // Clicking a message selects it and opens the box to reply, and
    // Esc closes the box.
    const textarea = page.locator(".compose-textarea");
    await row(ids[0]!).locator(".message-body").click();
    await expect(selected).toHaveAttribute("data-message-id", String(ids[0]));
    await expect(textarea).toBeFocused();
    await expect(row(ids[0]!)).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(textarea).toHaveCount(0);

    // r replies to the selected message's topic, too.
    await page.keyboard.press("r");
    await expect(textarea).toBeFocused();
    await expect(page.locator(".topic-input")).toHaveValue(topic);
    // Letters typed in the box are text, not shortcuts.
    await page.keyboard.type("jk");
    await expect(textarea).toHaveValue("jk");
    await expect(selected).toHaveAttribute("data-message-id", String(ids[0]));
    // Emptied, the box closes for the arrow keys, which move in the
    // feed.
    await textarea.fill("");
    await page.keyboard.press("ArrowDown");
    await expect(textarea).toHaveCount(0);
    await expect(selected).toHaveAttribute("data-message-id", String(ids[1]));
    await page.keyboard.press("ArrowUp");
    await expect(selected).toHaveAttribute("data-message-id", String(ids[0]));

    // ? shows the shortcuts, and Esc closes them.
    await page.keyboard.press("?");
    const dialog = page.getByRole("dialog", {name: "Keyboard shortcuts"});
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Next unread topic", {exact: true})).toBeVisible();
    // Keys in the overlay do not reach the feed.
    await page.keyboard.press("k");
    await expect(selected).toHaveAttribute("data-message-id", String(ids[0]));
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // s goes from a topic to its channel.
    const channel_id = await get_channel_id(me, CHANNEL);
    await page.keyboard.press("s");
    await expect(page).toHaveURL(new RegExp(`#narrow/channel/${channel_id}-${CHANNEL}$`));
    await expect(feed).toHaveAttribute("data-narrow-kind", "channel");
    // Esc goes to the user's home view, Inbox for the development
    // server's users.
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(/#inbox$/);
});

test("an input method's keys do not reach the app", async ({page, me}) => {
    await open_topic(page, me, unique_topic("input method"));
    const filter = page.getByRole("textbox", {name: "Filter left sidebar"});
    await filter.focus();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.imeSetComposition", {
        text: "かい",
        selectionStart: 2,
        selectionEnd: 2,
    });
    await expect(filter).toHaveValue("かい");
    // Escape would clear the filter and leave it.
    await page.keyboard.press("Escape");
    await expect(filter).toBeFocused();
    await expect(filter).toHaveValue("かい");

    await cdp.send("Input.insertText", {text: "会"});
    await expect(filter).toHaveValue("会");
    await page.keyboard.press("Escape");
    await expect(filter).toHaveValue("");
    await expect(filter).not.toBeFocused();
});

test("a notice can be pressed over a window that opens after it", async ({page, me, othello}) => {
    const topic = unique_topic("muted");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "To mute.");
    await open_topic(page, me, topic);
    await expect(page.locator(".message-feed").getByText("To mute.")).toBeVisible();
    await page.keyboard.press("Shift+M");
    const undo = page.getByRole("button", {name: "Undo mute"});
    await expect(undo).toBeVisible();
    // The notice takes no keys, and Undo is one Tab away.
    await page.keyboard.press("Tab");
    await expect(undo).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(undo).not.toBeFocused();
    await page.keyboard.press("/");
    await expect(page.getByRole("dialog").getByRole("combobox").first()).toBeFocused();
    await undo.click();
    await expect(undo).toBeHidden();
    await expect(page.getByRole("dialog")).toBeVisible();
});
