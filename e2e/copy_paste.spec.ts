import type {Page} from "@playwright/test";

import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {
    add_linkifier,
    delete_linkifier,
    dev_login,
    get_channel_id,
    send_channel_message,
} from "./zulip_api.ts";

test.use({user_email: "ZOE@zulip.com"});

// The local development server, whose links paste as Zulip links.
const REALM_URL = "http://localhost:9991";

// Selects the messages from the one with `start_text` to the one with
// `end_text`, as a mouse drag does, and copies them. Returns the
// copied HTML and plain text, as zulip/zulip's copy-messages
// end-to-end test reads them.
async function copy_messages(
    page: Page,
    start_text: string,
    end_text: string,
): Promise<{html: string; text: string}> {
    return await page.evaluate(
        ({start_text, end_text}) => {
            function content_of(text: string): Element {
                const content = [
                    ...document.querySelectorAll(".message-feed .message-content"),
                ].find((node) => node.textContent.trim() === text);
                if (content === undefined) {
                    throw new Error(`No message "${text}"`);
                }
                return content;
            }
            const range = document.createRange();
            range.setStartBefore(content_of(start_text));
            range.setEndAfter(content_of(end_text));
            const selection = window.getSelection()!;
            selection.removeAllRanges();
            selection.addRange(range);
            const clipboard_data = new DataTransfer();
            document.dispatchEvent(
                new ClipboardEvent("copy", {
                    bubbles: true,
                    cancelable: true,
                    clipboardData: clipboard_data,
                }),
            );
            return {
                html: clipboard_data.getData("text/html"),
                text: clipboard_data.getData("text/plain"),
            };
        },
        {start_text, end_text},
    );
}

// Pastes into the focused field, as Ctrl+V does with this clipboard.
async function paste(page: Page, data: {text: string; html?: string}): Promise<void> {
    await page.evaluate(({text, html}) => {
        const clipboard_data = new DataTransfer();
        clipboard_data.setData("text/plain", text);
        if (html !== undefined) {
            clipboard_data.setData("text/html", html);
        }
        const event = new ClipboardEvent("paste", {
            bubbles: true,
            cancelable: true,
            clipboardData: clipboard_data,
        });
        const target = document.activeElement;
        if (target?.dispatchEvent(event) === true && target instanceof HTMLTextAreaElement) {
            // Not handled: paste the plain text, as the browser does.
            target.setRangeText(text, target.selectionStart, target.selectionEnd, "end");
            target.dispatchEvent(new InputEvent("input", {bubbles: true}));
        }
    }, data);
}

test("copies messages across topics in Zulip's format, and pastes them as Markdown", async ({
    page,
    me,
}) => {
    const first_topic = unique_topic("copy one");
    const second_topic = unique_topic("copy two");
    // Messages of earlier runs can be in the same view.
    const text_a = unique_topic("copy paste test A");
    const text_b = unique_topic("copy paste test B");
    const text_c = unique_topic("copy paste test C");
    await send_channel_message(me, {channel: CHANNEL, topic: first_topic}, text_a);
    await send_channel_message(me, {channel: CHANNEL, topic: first_topic}, text_b);
    const last_id = await send_channel_message(me, {channel: CHANNEL, topic: second_topic}, text_c);

    const channel_id = await get_channel_id(me, CHANNEL);
    // Near the last message, rather than at the first unread one, and
    // without the messages that other tests send meanwhile.
    await page.goto(
        `/#narrow/channel/${channel_id}-${CHANNEL}/sender/${me.user_id}/near/${last_id}`,
    );
    const feed = page.locator(".message-feed");
    await expect(feed.getByText(text_c)).toBeVisible();

    const copied = await copy_messages(page, text_a, text_c);
    expect(copied.text.split("\n")).toEqual([
        `${CHANNEL} > ${first_topic} | Today`,
        `${me.full_name}:`,
        text_a,
        "",
        `${me.full_name}:`,
        text_b,
        "",
        `${CHANNEL} > ${second_topic} | Today`,
        `${me.full_name}:`,
        text_c,
    ]);

    // Within one message, the browser copies.
    const single = await copy_messages(page, text_b, text_b);
    expect(single.html).toBe("");

    await page.goto(
        `/#narrow/channel/${channel_id}-${CHANNEL}/topic/${encodeURIComponent(second_topic)}`,
    );
    await expect(feed.getByText(text_c)).toBeVisible();
    await page.getByRole("button", {name: `Message #${CHANNEL} > ${second_topic}`}).click();
    const textarea = page.getByRole("textbox", {name: "Message"});
    await expect(textarea).toBeFocused();
    await paste(page, copied);
    await expect(textarea).toHaveValue(
        [
            `**${CHANNEL} > ${first_topic}** | Today`,
            `**${me.full_name}:**`,
            text_a,
            "",
            `**${me.full_name}:**`,
            text_b,
            "",
            `**${CHANNEL} > ${second_topic}** | Today`,
            `**${me.full_name}:**`,
            text_c,
        ].join("\n"),
    );
});

test("pastes HTML as Markdown and Zulip links as channel links", async ({page, me}) => {
    const topic = unique_topic("paste");
    await send_channel_message(me, {channel: CHANNEL, topic}, "Start of the topic.");
    const channel_id = await get_channel_id(me, CHANNEL);
    await page.goto(`/#narrow/channel/${channel_id}-${CHANNEL}/topic/${encodeURIComponent(topic)}`);
    await expect(page.locator(".message-feed").getByText("Start of the topic.")).toBeVisible();
    await page.getByRole("button", {name: `Message #${CHANNEL} > ${topic}`}).click();
    const textarea = page.getByRole("textbox", {name: "Message"});
    await expect(textarea).toBeFocused();

    await paste(page, {
        text: "A list:\nbold\nlink",
        html: '<p>A list:</p><ul><li><b>bold</b></li><li><a href="https://zulip.com/">link</a></li></ul>',
    });
    await expect(textarea).toHaveValue("A list:\n* **bold**\n* [link](https://zulip.com/)");

    // Undo gives back the plain text that the browser would paste.
    await textarea.press("ControlOrMeta+z");
    await expect(textarea).toHaveValue("A list:\nbold\nlink");

    // Many lines arrive at once: one input event for each froze the
    // page. Text that looks like HTML stays as it is.
    await textarea.fill("");
    await textarea.evaluate((element) => {
        element.dataset["inputs"] = "0";
        element.addEventListener("input", () => {
            element.dataset["inputs"] = String(Number(element.dataset["inputs"]) + 1);
        });
    });
    const numbers = Array.from({length: 200}, (_, index) => index);
    await paste(page, {
        text: "plain",
        html: numbers.map((n) => `<p><b>${n}</b> &lt;i&gt; &amp;amp;</p>`).join(""),
    });
    await expect(textarea).toHaveValue(numbers.map((n) => `**${n}** <i> &amp;`).join("\n\n"));
    const inputs = await textarea.evaluate((element) => Number(element.dataset["inputs"]));
    expect(inputs).toBeLessThan(10);
    await textarea.press("ControlOrMeta+z");
    await expect(textarea).toHaveValue("plain");

    await textarea.fill("See ");
    await paste(page, {
        text: `${REALM_URL}/#narrow/channel/${channel_id}-${CHANNEL}/topic/lunch/near/42`,
    });
    await expect(textarea).toHaveValue(`See #**${CHANNEL}>lunch@42** `);

    // With a selection, a URL makes a link of it.
    await textarea.fill("the docs here");
    await textarea.evaluate((element: HTMLTextAreaElement) => {
        element.setSelectionRange(4, 8);
    });
    await paste(page, {text: "https://zulip.com/help/"});
    await expect(textarea).toHaveValue("the [docs](https://zulip.com/help/) here");
});

test("pastes a linkifier's URL as its text, once the linkifier exists", async ({page, me}) => {
    const iago = await dev_login("iago@zulip.com");
    const topic = unique_topic("reverse linkifier");
    await send_channel_message(me, {channel: CHANNEL, topic}, "Linkifier paste test.");
    const channel_id = await get_channel_id(me, CHANNEL);
    await page.goto(`/#narrow/channel/${channel_id}-${CHANNEL}/topic/${encodeURIComponent(topic)}`);
    await expect(page.locator(".message-feed").getByText("Linkifier paste test.")).toBeVisible();
    await page.getByRole("button", {name: `Message #${CHANNEL} > ${topic}`}).click();
    const textarea = page.getByRole("textbox", {name: "Message"});
    await expect(textarea).toBeFocused();

    // A name of its own, so that the linkifiers of other tests do not
    // reverse the same URL.
    const name = `e2epaste${Date.now()}`;
    const url = `https://tracker.example.com/${name}/issues/1234`;
    await paste(page, {text: url});
    await expect(textarea).toHaveValue(url);

    const linkifier_id = await add_linkifier(iago, {
        pattern: `${name}#(?P<id>[0-9]+)`,
        // {id} is the templates' variable, not an interpolation.
        // eslint-disable-next-line unicorn/no-incorrect-template-string-interpolation
        url_template: `https://tracker.example.com/${name}/issues/{id}`,
        example_input: `${name}#1234`,
        // eslint-disable-next-line unicorn/no-incorrect-template-string-interpolation
        reverse_template: `${name}#{id}`,
    });
    try {
        // The realm_linkifiers event brings the linkifier.
        await expect(async () => {
            await textarea.fill("See ");
            await paste(page, {text: url});
            await expect(textarea).toHaveValue(`See ${name}#1234`, {timeout: 500});
        }).toPass();

        // Undo gives back the URL.
        await textarea.press("ControlOrMeta+z");
        await expect(textarea).toHaveValue(`See ${url}`);

        // A link with other text stays a link.
        await textarea.fill("");
        await paste(page, {
            text: "the issue",
            html: `<a href="${url}">the issue</a>`,
        });
        await expect(textarea).toHaveValue(`[the issue](${url})`);
    } finally {
        await delete_linkifier(iago, linkifier_id);
    }
});

test("offers to turn a long paste into a file in the message edit form", async ({page, me}) => {
    const topic = unique_topic("edit paste");
    const message_id = await send_channel_message(me, {channel: CHANNEL, topic}, "Short.");
    const channel_id = await get_channel_id(me, CHANNEL);
    await page.goto(`/#narrow/channel/${channel_id}-${CHANNEL}/topic/${encodeURIComponent(topic)}`);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await row.hover();
    await row.getByRole("button", {name: "Edit message (e)"}).click();
    const field = row.getByRole("textbox", {name: "Message"});
    await expect(field).toHaveValue("Short.");
    // As Zulip, the message's controls hide while it is edited, so
    // that they do not cover the banner.
    await expect(row.locator(".message-controls")).toHaveCount(0);
    await field.press("End");

    const text = "z".repeat(6000);
    await paste(page, {text});
    const banner = row.locator(".compose-banner-long-paste");
    await expect(banner).toHaveText(/Paste text directly or convert to a file\?/);
    await expect(banner.getByRole("button", {name: "Paste"})).toBeFocused();
    await expect(field).toHaveValue("Short.");

    await banner.getByRole("button", {name: "Convert"}).click();
    await expect(banner).toBeHidden();
    await expect(row.locator(".compose-file-chip")).toHaveText("PastedText.txt");
    await expect(row.locator(".compose-file-chip .progress-ring")).toHaveCount(0);
    await row.getByRole("button", {name: "Save", exact: true}).click();
    await expect(row.locator(".message-body a")).toHaveText("PastedText.txt");
    await expect(row.locator(".message-controls")).toHaveCount(1);
});

test("prints the messages without the rest of the app", async ({page, me}) => {
    const topic = unique_topic("print");
    await send_channel_message(me, {channel: CHANNEL, topic}, "A message to print.");
    const channel_id = await get_channel_id(me, CHANNEL);
    await page.goto(`/#narrow/channel/${channel_id}-${CHANNEL}/topic/${encodeURIComponent(topic)}`);
    const message = page.locator(".message-feed").getByText("A message to print.");
    await expect(message).toBeVisible();
    await expect(page.locator(".app-left-column")).toBeVisible();

    // While printing, the page does not lay out the list again, so
    // only the styles are checked here.
    await page.emulateMedia({media: "print"});
    await expect(page.locator(".message-feed-list")).toHaveCSS("overflow-y", "visible");
    await expect(page.locator(".app-left-column")).toBeHidden();
    await expect(page.locator(".compose-area")).toBeHidden();
    await page.emulateMedia({media: "screen"});

    // In the help overlay, Ctrl+P prints its current tab alone.
    await page.evaluate(() => {
        Object.defineProperty(window, "print", {
            value() {
                const container = document.querySelector("#zulip-print-container");
                document.body.dataset["printed"] =
                    container?.querySelector(".zulip-print-title")?.textContent ?? "";
            },
        });
    });
    await page.keyboard.press("?");
    const overlay = page.getByRole("dialog", {name: "Keyboard shortcuts"});
    await expect(overlay).toBeVisible();
    await overlay.press("ControlOrMeta+p");
    await expect(page.locator("body")).toHaveAttribute("data-printed", "Keyboard shortcuts");
});

test("text stays selected while its message is scrolled far away", async ({page, me}) => {
    // Sending the messages takes a while on the development server.
    test.setTimeout(90_000);
    const topic = unique_topic("select far");
    const lines = Array.from({length: 9}, (_, index) => `Line ${index + 1}`).join("\n\n");
    // Array.fromAsync sends them one at a time, in order.
    const ids = await Array.fromAsync(
        Array.from({length: 16}, (_, index) => `Message ${index + 1}.\n\n${lines}`),
        async (content) => send_channel_message(me, {channel: CHANNEL, topic}, content),
    );
    await open_topic(page, me, topic);
    const list = page.locator(".message-feed-list");
    const first = list.getByText("Message 1.", {exact: true});
    const last = list.getByText("Message 16.", {exact: true});

    await expect(async () => {
        await list.hover();
        await page.mouse.wheel(0, -20_000);
        await expect(first).toBeInViewport({timeout: 1000});
    }).toPass();
    await first.selectText();
    await list.hover();
    await page.mouse.wheel(0, 20_000);
    await expect(last).toBeInViewport();
    const selected_text = async (): Promise<string | undefined> =>
        page.evaluate(() => document.getSelection()?.toString().trim());
    expect(await selected_text()).toBe("Message 1.");

    // Everything up to here, with the messages no longer on screen.
    await last.click({modifiers: ["Shift"]});
    await expect(list.locator(".message-row")).toHaveCount(ids.length);
    const copied = await page.evaluate(() => {
        const clipboard_data = new DataTransfer();
        document.dispatchEvent(
            new ClipboardEvent("copy", {cancelable: true, clipboardData: clipboard_data}),
        );
        return clipboard_data.getData("text/plain");
    });
    expect(copied.match(/^Message \d+/gm)).toHaveLength(ids.length);
});
