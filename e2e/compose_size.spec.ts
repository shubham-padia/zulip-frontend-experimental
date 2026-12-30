import {CHANNEL, expect, open_new_topic, open_topic, test, unique_topic} from "./fixtures.ts";
import {send_channel_message} from "./zulip_api.ts";

test.use({user_email: "ZOE@zulip.com"});

test("expands, maximizes and collapses the compose box", async ({page, me, othello}) => {
    const topic = unique_topic("compose size");
    // With an unread message elsewhere, the feed shows its button to
    // go there, which the full size box must cover.
    const unread_topic = unique_topic("unread elsewhere");
    await send_channel_message(othello, {channel: CHANNEL, topic: unread_topic}, "Unread.");
    await open_new_topic(page, me, topic);

    const box = page.locator(".compose-box");
    const textarea = page.getByRole("textbox", {name: "Message"});
    const viewport = page.viewportSize()!;
    // The box scales in as it opens.
    await box.evaluate(async (element) => {
        await Promise.all(element.getAnimations().map(async (animation) => animation.finished));
    });
    const original_height = (await box.boundingBox())!.height;

    await box.hover();
    await page.getByRole("button", {name: "Expand compose box"}).click();
    await expect(textarea).toBeFocused();
    await expect
        .poll(async () => (await box.boundingBox())!.height)
        .toBeCloseTo(viewport.height * 0.4, 0);

    await page.getByRole("button", {name: "Maximize compose box"}).click();
    // The box covers the feed.
    await expect
        .poll(async () => (await box.boundingBox())!.height)
        .toBeGreaterThan(viewport.height * 0.6);
    const first_message = page.locator(".message-feed").getByText("Start of the topic.");
    expect((await box.boundingBox())!.y).toBeLessThan((await first_message.boundingBox())!.y);

    await page.getByRole("button", {name: "Collapse compose box"}).click();
    await expect
        .poll(async () => (await box.boundingBox())!.height)
        .toBeCloseTo(original_height, 0);

    // Sending a message from the full size box makes it small again.
    await page.getByRole("button", {name: "Expand compose box"}).click();
    await page.getByRole("button", {name: "Maximize compose box"}).click();
    await textarea.fill("Sent from a big box.");
    await page.getByRole("button", {name: "Send", exact: true}).click();
    await expect(page.locator(".message-feed").getByText("Sent from a big box.")).toBeVisible();
    await expect(page.getByRole("button", {name: "Expand compose box"})).toBeAttached();
    await expect
        .poll(async () => (await box.boundingBox())!.height)
        .toBeCloseTo(original_height, 0);
});

test("says which keys send before Send, in line with it", async ({page, me}) => {
    await open_new_topic(page, me, unique_topic("hint"));
    const hint = page.locator(".compose-send-hint");
    await expect(hint).toBeVisible();
    const center = (box: {y: number; height: number}): number => box.y + box.height / 2;
    // Once the box has scaled in.
    await expect(async () => {
        const hint_box = (await hint.boundingBox())!;
        const send_box = (await page.locator(".compose-send-button").boundingBox())!;
        expect(hint_box.x + hint_box.width).toBeLessThan(send_box.x);
        expect(Math.abs(center(hint_box) - center(send_box))).toBeLessThan(2);
    }).toPass({timeout: 5000});
});

test("goes to the conversation of the compose box with Ctrl+.", async ({page, me}) => {
    const topic = unique_topic("compose target");
    // Other tests' messages are in the combined feed too.
    const text = `Start of ${topic}.`;
    await send_channel_message(me, {channel: CHANNEL, topic}, text);
    await open_topic(page, me, topic);
    await page.getByRole("button", {name: `Message #${CHANNEL} > ${topic}`}).click();
    const textarea = page.getByRole("textbox", {name: "Message"});
    await textarea.fill("Still writing");

    // Text keeps the box open in another view.
    await page.goto("/#feed");
    await expect(textarea).toHaveValue("Still writing");
    // The shortcut works while typing.
    await textarea.press("ControlOrMeta+.");

    await expect(page).toHaveURL(/\/topic\//);
    await expect(page.locator(".message-feed").getByText(text)).toBeVisible();
    await expect(textarea).toHaveValue("Still writing");
    await expect(textarea).toBeFocused();
});

test("keeps the pickers inside a short window", async ({page, me}) => {
    const topic = unique_topic("short window");
    await send_channel_message(me, {channel: CHANNEL, topic}, "Start of the topic.");
    await page.setViewportSize({width: 1000, height: 400});
    await open_topic(page, me, topic);
    await page.getByRole("button", {name: `Message #${CHANNEL} > ${topic}`}).click();

    await page.getByRole("button", {name: "Add emoji", exact: true}).click();
    const emoji_picker = page.getByRole("dialog", {name: "Emoji picker"});
    await expect(emoji_picker.getByRole("button", {name: "grinning", exact: true})).toBeVisible();
    await expect(emoji_picker).toBeInViewport({ratio: 1});
    // It follows its button when the window changes size.
    await page.setViewportSize({width: 1000, height: 600});
    const button = page.getByRole("button", {name: "Add emoji", exact: true});
    await expect
        .poll(async () => {
            const [picker_box, button_box] = [
                await emoji_picker.boundingBox(),
                await button.boundingBox(),
            ];
            return button_box!.y - (picker_box!.y + picker_box!.height);
        })
        .toBeCloseTo(6, 0);
    await page.keyboard.press("Escape");

    await page.setViewportSize({width: 1000, height: 400});
    await page.getByRole("button", {name: `Channel: ${CHANNEL}`}).click();
    const channel_picker = page.getByRole("dialog", {name: "Select a channel"});
    await expect(channel_picker).toBeInViewport({ratio: 1});
});
