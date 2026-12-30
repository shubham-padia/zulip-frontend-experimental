import type {Page} from "@playwright/test";

import {CHANNEL, expect, open_new_topic, open_topic, test, unique_topic} from "./fixtures.ts";
import {
    type ZulipUser,
    get_channel_id,
    get_direct_message_ids,
    get_enter_sends,
    get_raw_content,
    get_subscriptions,
    get_topic_message_ids,
    send_channel_message,
    set_enter_sends,
} from "./zulip_api.ts";

test.use({user_email: "AARON@zulip.com"});

// Holds each message send until the local echo has been checked, so
// that a fast server cannot replace the echo before the test sees it.
async function hold_sends(page: Page): Promise<() => void> {
    const {promise: released, resolve} = Promise.withResolvers<undefined>();
    await page.route("**/json/messages", async (route) => {
        if (route.request().method() === "POST") {
            await released;
        }
        await route.fallback();
    });
    return () => {
        resolve(undefined);
    };
}

for (const enter_sends of [true, false]) {
    test(`sends with ${enter_sends ? "Enter" : "Ctrl+Enter"} when enter_sends is ${enter_sends}`, async ({
        page,
        me,
    }) => {
        const original = await get_enter_sends(me);
        await set_enter_sends(me, enter_sends);
        try {
            const topic = unique_topic("compose");
            await open_new_topic(page, me, topic);
            const release = await hold_sends(page);

            const textarea = page.getByRole("textbox", {name: "Message"});
            await textarea.fill("First line");
            // The other key adds a line break instead of sending.
            await textarea.press(enter_sends ? "Control+Enter" : "Enter");
            await textarea.pressSequentially("second line");
            await expect(textarea).toHaveValue("First line\nsecond line");
            await textarea.press(enter_sends ? "Enter" : "Control+Enter");

            const feed = page.locator(".message-feed");
            const echo = feed.locator(".message-row-local-echo");
            await expect(echo).toContainText("second line");
            await expect(textarea).toHaveValue("");

            release();
            await expect(echo).toHaveCount(0);
            const sent = feed.locator(".message-row", {hasText: "second line"});
            await expect(sent).toHaveCount(1);
            const message_ids = await get_topic_message_ids(me, {channel: CHANNEL, topic});
            const sent_id = message_ids.at(-1)!;
            await expect(sent).toHaveAttribute("data-message-id", String(sent_id));
            expect(await get_raw_content(me, sent_id)).toBe("First line\nsecond line");
        } finally {
            await set_enter_sends(me, original);
        }
    });
}

test("Tab goes from the topic to the message, then to Send", async ({page, me}) => {
    const topic = unique_topic("tab");
    await page.goto(`/#narrow/channel/${await get_channel_id(me, CHANNEL)}`);
    await expect(page.locator(".message-row-selected")).toBeVisible();
    await page.keyboard.press("c");
    await expect(page.locator(".topic-input")).toBeFocused();
    await page.keyboard.type(topic);
    await page.keyboard.press("Tab");
    const textarea = page.locator(".compose-textarea");
    await expect(textarea).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(page.locator(".topic-input")).toBeFocused();
    await page.keyboard.press("Tab");
    const content = `${topic}: sent with Tab and Enter.`;
    await page.keyboard.type(content);
    await page.keyboard.press("Tab");
    await expect(page.locator(".compose-send-button")).toBeFocused();
    await page.keyboard.press("Enter");
    // Sending goes to the message's own topic.
    await expect(page.locator(".message-row")).toHaveCount(1);
    await expect(page.locator(".message-row", {hasText: content})).toBeVisible();

    // The edit form too.
    await page.keyboard.press("Escape");
    await page.keyboard.press("End");
    await page.keyboard.press("e");
    await expect(page.locator(".message-edit-textarea")).toBeFocused();
    await expect(page.locator(".message-edit-textarea")).toHaveValue(content);
    await page.keyboard.type(" Edited.");
    await page.keyboard.press("Tab");
    await expect(page.locator(".message-edit-save")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator(".message-edit-cancel")).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(page.locator(".message-edit-save")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator(".message-row", {hasText: "Enter. Edited."})).toBeVisible();
});

test("continues lists on Enter, in view and with undo", async ({page, me}) => {
    const original = await get_enter_sends(me);
    await set_enter_sends(me, false);
    try {
        await open_new_topic(page, me, unique_topic("compose lists"));
        const textarea = page.getByRole("textbox", {name: "Message"});
        await textarea.fill(Array.from({length: 60}, () => "line").join("\n"));
        await textarea.press("Control+End");
        for (const line of ["", "- one", "two", "three"]) {
            await textarea.pressSequentially(line);
            await textarea.press("Enter");
        }
        await expect(textarea).toHaveValue(/line\n- one\n- two\n- three\n- $/);
        // The box is full by now, and follows the cursor.
        const from_bottom = await textarea.evaluate(
            (element) => element.scrollHeight - element.clientHeight - element.scrollTop,
        );
        expect(from_bottom).toBeLessThan(12);

        await textarea.press("Control+]");
        await expect(textarea).toHaveValue(/\n- three\n {2}- $/);
        await textarea.press("Control+z");
        await expect(textarea).toHaveValue(/\n- three\n- $/);
        await textarea.fill("");
    } finally {
        await set_enter_sends(me, original);
    }
});

test("renders Markdown in the local echo", async ({page, me}) => {
    const topic = unique_topic("markdown echo");
    await open_new_topic(page, me, topic);
    const release = await hold_sends(page);

    const textarea = page.getByRole("textbox", {name: "Message"});
    await textarea.fill("Some **bold** text and `code`, for @**King Hamlet**");
    await page.getByRole("button", {name: "Send", exact: true}).click();

    const echo = page.locator(".message-feed .message-row-local-echo");
    await expect(echo.locator("strong")).toHaveText("bold");
    await expect(echo.locator("code")).toHaveText("code");
    await expect(echo.locator(".user-mention")).toHaveText("@King Hamlet");

    release();
    await expect(echo).toHaveCount(0);
    const sent = page.locator(".message-feed .message-row", {hasText: "Some bold text"});
    await expect(sent.locator("strong")).toHaveText("bold");
});

test("renders a formula in the local echo", async ({page, me}) => {
    await open_new_topic(page, me, unique_topic("formula echo"));
    const release = await hold_sends(page);

    // KaTeX loads for the first formula.
    const textarea = page.getByRole("textbox", {name: "Message"});
    const katex_loaded = page.waitForResponse(/katex.*\.m?js/);
    await textarea.fill("Einstein: $$E = mc^2$$");
    await (await katex_loaded).finished();
    await page.getByRole("button", {name: "Send", exact: true}).click();

    const echo = page.locator(".message-feed .message-row-local-echo");
    await expect(echo.locator(".katex-html")).toBeVisible();

    release();
    await expect(echo).toHaveCount(0);
    const sent = page.locator(".message-feed .message-row", {hasText: "Einstein"});
    await expect(sent.locator(".katex-html")).toBeVisible();
});

test("opens, closes with Esc and keeps the draft", async ({page, me}) => {
    const topic = unique_topic("draft");
    await open_new_topic(page, me, topic);
    const textarea = page.getByRole("textbox", {name: "Message"});
    await expect(textarea).toBeFocused();
    await textarea.fill("A draft to keep");
    await page.keyboard.press("Escape");
    await expect(textarea).toHaveCount(0);
    const reply = page.getByRole("button", {name: `Message #${CHANNEL} > ${topic}`});
    // The keys act on the page again.
    await expect(page.locator("body")).toBeFocused();
    await reply.click();
    await expect(textarea).toHaveValue("A draft to keep ");
    await page.getByRole("button", {name: "Cancel compose"}).click();
    await expect(textarea).toHaveCount(0);
});

test("starts a new topic with c and sends to it", async ({page, me}) => {
    const topic = unique_topic("new topic");
    await open_topic(page, me, unique_topic("elsewhere"));
    await expect(page.getByRole("button", {name: /^Message #/})).toBeVisible();
    await page.keyboard.press("c");
    const topic_input = page.getByRole("combobox", {name: "Topic"});
    await expect(topic_input).toBeFocused();
    await expect(topic_input).toHaveValue("");
    await topic_input.fill(topic);
    await topic_input.press("Enter");
    const textarea = page.getByRole("textbox", {name: "Message"});
    await expect(textarea).toBeFocused();
    await textarea.fill("First message of a new topic");
    await page.getByRole("button", {name: "Send", exact: true}).click();
    await expect
        .poll(async () => get_topic_message_ids(me, {channel: CHANNEL, topic}))
        .toHaveLength(1);
});

test("moves to the conversation of a message sent from elsewhere", async ({page, me}) => {
    const topic = unique_topic("jump");
    await open_topic(page, me, unique_topic("elsewhere"));
    await expect(page.getByRole("button", {name: /^Message #/})).toBeVisible();
    await page.keyboard.press("c");
    const topic_input = page.getByRole("combobox", {name: "Topic"});
    await topic_input.fill(topic);
    await topic_input.press("Enter");
    await page.getByRole("textbox", {name: "Message"}).fill("Sent to another topic");
    await page.getByRole("button", {name: "Send", exact: true}).click();
    // As the web app with web_navigate_to_sent_message on, its
    // default, the view moves to the new topic.
    await expect(page).toHaveURL(/\/topic\/.+\/near\/\d+$/);
    await expect(page.locator(".narrow-title-topic")).toHaveText(topic);
    await expect(page.locator(".message-feed").getByText("Sent to another topic")).toBeVisible();
});

test("offers to scroll down to a message sent from further up", async ({page, me}) => {
    const topic = unique_topic("sent below");
    const long_message = Array.from({length: 12}, (_, index) => `Line ${index}`).join("\n");
    for (let count = 0; count < 6; count += 1) {
        await send_channel_message(me, {channel: CHANNEL, topic}, long_message);
    }
    await open_topic(page, me, topic);
    const feed = page.locator(".message-feed");
    await expect(feed.getByText("Line 11").last()).toBeVisible();
    await feed.hover();
    await page.mouse.wheel(0, -3000);
    await page.keyboard.press("r");
    await page.getByRole("textbox", {name: "Message"}).fill("Down here");
    await page.getByRole("button", {name: "Send", exact: true}).click();
    const toast = page.locator(".compose-sent-toast");
    await expect(toast).toContainText("Scroll down to view your message.");
    await toast.getByRole("button", {name: "Scroll down"}).click();
    await expect(feed.getByText("Down here")).toBeInViewport();
    await expect(toast).toBeHidden();
});

test("starts a new topic from a channel's row in the left sidebar", async ({page, me}) => {
    const topic = unique_topic("sidebar topic");
    await open_topic(page, me, unique_topic("elsewhere"));
    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    const row = sidebar.locator(".channel-item").filter({
        has: page.locator(".channel-row", {hasText: CHANNEL}),
    });
    const button = row.getByRole("button", {name: "Start a new topic"});
    await expect(button).toHaveCSS("opacity", "0");
    await row.locator(".channel-row").hover();
    await expect(button).toHaveCSS("opacity", "1");
    await button.click();
    const topic_input = page.getByRole("combobox", {name: "Topic"});
    await expect(topic_input).toBeFocused();
    await expect(topic_input).toHaveValue("");
    await topic_input.fill(topic);
    await topic_input.press("Enter");
    const textarea = page.getByRole("textbox", {name: "Message"});
    await textarea.fill("First message from the sidebar");
    await page.getByRole("button", {name: "Send", exact: true}).click();
    await expect
        .poll(async () => get_topic_message_ids(me, {channel: CHANNEL, topic}))
        .toHaveLength(1);
});

test("sends a new direct message to a typed recipient", async ({page, me, othello}) => {
    await open_topic(page, me, unique_topic("dm start"));
    await page.getByRole("button", {name: "New direct message"}).click();
    const recipients = page.getByRole("combobox", {name: "Add recipients"});
    await expect(recipients).toBeFocused();
    await recipients.fill("othello");
    await page.getByRole("option", {name: new RegExp(othello.full_name)}).click();
    await expect(page.locator(".pill")).toHaveText([othello.full_name]);
    const content = `Hello ${unique_topic("dm")}`;
    const textarea = page.getByRole("textbox", {name: "Message"});
    await textarea.fill(content);
    await page.getByRole("button", {name: "Send", exact: true}).click();
    await expect(textarea).toHaveValue("");
    await expect
        .poll(async () => {
            const ids = await get_direct_message_ids(me, [othello.user_id]);
            return Promise.all(ids.slice(-1).map(async (id) => get_raw_content(me, id)));
        })
        .toEqual([content]);
});

test("formats with a shortcut and previews the message", async ({page, me}) => {
    const topic = unique_topic("format");
    await open_new_topic(page, me, topic);
    const textarea = page.getByRole("textbox", {name: "Message"});
    await textarea.fill("bold words");
    await textarea.press("ControlOrMeta+a");
    await textarea.press("ControlOrMeta+b");
    await expect(textarea).toHaveValue("**bold words**");
    // The browser's undo takes the formatting back.
    await textarea.press("ControlOrMeta+z");
    await expect(textarea).toHaveValue("bold words");
    await textarea.press("ControlOrMeta+a");
    await page.getByRole("button", {name: "Formatting", exact: true}).click();
    await page.getByRole("button", {name: "Italic"}).click();
    await expect(textarea).toHaveValue("*bold words*");

    const preview_button = page.getByRole("button", {name: "Preview mode"});
    await preview_button.click();
    await expect(preview_button).toHaveAttribute("aria-pressed", "true");
    const preview = page.getByRole("region", {name: "Message preview"});
    await expect(preview.locator("em")).toHaveText("bold words");
    await expect(textarea).toBeHidden();
    await preview_button.click();
    await expect(textarea).toBeFocused();
    await expect(textarea).toHaveValue("*bold words*");
});

test("uploads a file into the message and sends it", async ({page, me}) => {
    const topic = unique_topic("upload");
    await open_new_topic(page, me, topic);
    const textarea = page.getByRole("textbox", {name: "Message"});
    await textarea.fill("The notes:");
    await page.locator(".compose-file-input").setInputFiles({
        name: "notes.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("e2e upload"),
    });
    await expect(textarea).toHaveValue(
        /^The notes:\n\[notes\.txt\]\(\/user_uploads\/[^)]+\/notes\.txt\)\n$/,
    );
    await expect(page.locator(".compose-uploads")).toHaveCount(0);
    await page.getByRole("button", {name: "Send", exact: true}).click();
    await expect
        .poll(async () => {
            const ids = await get_topic_message_ids(me, {channel: CHANNEL, topic});
            return ids.length < 2 ? undefined : get_raw_content(me, ids.at(-1)!);
        })
        .toMatch(/^The notes:\n\[notes\.txt\]\(\/user_uploads\/.+\/notes\.txt\)$/);
});

// The newest direct message to the user, once it holds content.
async function expect_direct_message(
    me: ZulipUser,
    user_id: number,
    content: string,
): Promise<void> {
    await expect
        .poll(async () => {
            const ids = await get_direct_message_ids(me, [user_id]);
            return Promise.all(ids.slice(-1).map(async (id) => get_raw_content(me, id)));
        })
        .toEqual([content]);
}

test("inserts a mention picked from the typeahead", async ({page, me, othello}) => {
    const topic = unique_topic("mention");
    await open_new_topic(page, me, topic);
    const textarea = page.getByRole("textbox", {name: "Message"});
    await textarea.pressSequentially("Hi @othel");
    const option = page.getByRole("option", {name: new RegExp(othello.full_name)});
    await expect(option).toBeVisible();
    // Enter picks the suggestion, whatever the enter_sends setting.
    await textarea.press("Enter");
    await expect(option).toHaveCount(0);
    await expect(textarea).toHaveValue(`Hi @**${othello.full_name}** `);
    await page.getByRole("button", {name: "Send", exact: true}).click();
    await expect
        .poll(async () => {
            const ids = await get_topic_message_ids(me, {channel: CHANNEL, topic});
            return ids.length < 2 ? undefined : get_raw_content(me, ids.at(-1)!);
        })
        .toBe(`Hi @**${othello.full_name}**`);
});

test("changes the channel with the channel picker", async ({page, me}) => {
    const other = (await get_subscriptions(me))
        .map((subscription) => subscription.name)
        .filter((name) => name !== CHANNEL)
        .toSorted()[0]!;
    const topic = unique_topic("picker");
    await open_new_topic(page, me, topic);
    await page.getByRole("button", {name: `Channel: ${CHANNEL}`}).click();
    const popover = page.getByRole("dialog", {name: "Select a channel"});
    await popover.getByRole("combobox", {name: "Filter channels"}).fill(other);
    await popover.getByRole("option", {name: other, exact: true}).click();
    await expect(page.getByRole("button", {name: `Channel: ${other}`})).toBeVisible();
    const topic_input = page.getByRole("combobox", {name: "Topic"});
    await expect(topic_input).toBeFocused();
    await expect(topic_input).toHaveValue(topic);
    await page.getByRole("textbox", {name: "Message"}).fill("Moved to another channel");
    await page.getByRole("button", {name: "Send", exact: true}).click();
    await expect
        .poll(async () => get_topic_message_ids(me, {channel: other, topic}))
        .toHaveLength(1);
});

test("switches to a direct message and sends to a recipient pill", async ({page, me, othello}) => {
    await open_new_topic(page, me, unique_topic("to dm"));
    await page.getByRole("button", {name: `Channel: ${CHANNEL}`}).click();
    await page.getByRole("option", {name: "Direct message"}).click();
    await expect(page.getByRole("button", {name: "Direct message", exact: true})).toBeVisible();
    const recipients = page.getByRole("combobox", {name: "Add recipients"});
    await expect(recipients).toBeFocused();
    await recipients.pressSequentially("othello");
    await expect(page.getByRole("option", {name: new RegExp(othello.full_name)})).toBeVisible();
    await recipients.press("Enter");
    await expect(page.locator(".pill")).toHaveText([othello.full_name]);
    await recipients.press("Enter");
    const textarea = page.getByRole("textbox", {name: "Message"});
    await expect(textarea).toBeFocused();
    const content = `Pill ${unique_topic("dm")}`;
    await textarea.fill(content);
    await page.getByRole("button", {name: "Send", exact: true}).click();
    await expect(textarea).toHaveValue("");
    await expect_direct_message(me, othello.user_id, content);
});

test("inserts an emoji from the emoji picker", async ({page, me}) => {
    await open_new_topic(page, me, unique_topic("emoji"));
    const textarea = page.getByRole("textbox", {name: "Message"});
    await textarea.fill("Look");
    await page.getByRole("button", {name: "Add emoji", exact: true}).click();
    const picker = page.getByRole("dialog", {name: "Emoji picker"});
    const filter = picker.getByRole("textbox", {name: "Filter emoji"});
    await expect(filter).toBeFocused();
    await filter.fill("octopus");
    await expect(picker.getByRole("button", {name: "octopus", exact: true})).toBeVisible();
    await filter.press("Enter");
    await expect(picker).toHaveCount(0);
    await expect(textarea).toBeFocused();
    await expect(textarea).toHaveValue("Look :octopus: ");
});

test("Tab stays in the open compose box", async ({page, me}) => {
    const topic = unique_topic("tab");
    await open_new_topic(page, me, topic);
    const compose_box = page.locator("form.compose-box");
    const focus_in_box = async (): Promise<boolean> =>
        await compose_box.evaluate((element) => element.contains(document.activeElement));
    for (const key of ["Tab", "Shift+Tab"]) {
        for (let presses = 0; presses < 40; presses += 1) {
            await page.keyboard.press(key);
        }
        expect(await focus_in_box()).toBe(true);
    }
});

test("the closed box says what starts something new where it has room", async ({page, me}) => {
    await page.setViewportSize({width: 1280, height: 800});
    const topic = unique_topic("start buttons");
    await open_topic(page, me, topic);
    const compose = page.getByRole("region", {name: "Compose message"});
    const start = compose.locator(".compose-new-conversation-button");
    const direct_message = compose.locator(".compose-new-dm-button");
    const plus = compose.locator(".compose-new-message-button");
    await expect(start.getByText("Start new conversation")).toBeVisible();
    await expect(direct_message.getByText("New direct message")).toBeVisible();
    await expect(plus).toBeHidden();

    const labels = await compose.locator(".compose-bar-start-button-label").all();
    for (const label of labels) {
        expect(
            await label.evaluate((element) => element.scrollWidth - element.clientWidth),
        ).toBeLessThanOrEqual(0);
    }

    const recipient = await compose.locator(".compose-reply-button").boundingBox();
    expect(recipient!.width).toBeGreaterThan(200);

    // Beside the Inbox's list, both stay, as icons.
    await page.setViewportSize({width: 1440, height: 800});
    await page.goto("/#inbox");
    await expect(page.getByRole("heading", {name: "Inbox", level: 1})).toBeVisible();
    await expect(start).toBeVisible();
    await expect(start.getByText("Start new conversation")).toBeHidden();
    await expect(direct_message).toBeVisible();
    await expect(direct_message.getByText("New direct message")).toBeHidden();

    // On a narrow screen, one plus.
    await open_topic(page, me, topic);
    await page.setViewportSize({width: 800, height: 800});
    await expect(start).toBeHidden();
    await expect(direct_message).toBeHidden();
    await plus.click();
    await expect(page.locator(".compose-box")).toBeVisible();
});
