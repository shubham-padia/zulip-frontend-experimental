import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {send_channel_message} from "./zulip_api.ts";

test.use({user_email: "AARON@zulip.com"});

test("shows an uploaded image in its proportions, and opens it", async ({page, me}) => {
    const topic = unique_topic("image");
    await send_channel_message(me, {channel: CHANNEL, topic}, "Start of the topic.");
    await open_topic(page, me, topic);
    await expect(page.locator(".message-row")).toHaveCount(1);
    await page.keyboard.press("r");
    await page.locator(".compose-file-input").setInputFiles({
        name: "wide.png",
        mimeType: "image/png",
        buffer: await page.screenshot({clip: {x: 0, y: 0, width: 600, height: 300}}),
    });
    await expect(page.getByRole("textbox", {name: "Message"})).toHaveValue(/\/user_uploads\//);
    await page.getByRole("button", {name: "Send", exact: true}).click();

    // The server's own rendering, once it has the thumbnail.
    const image = page.locator(".message-thumbnail-gallery img.inline-image[src^='blob:']");
    await expect(image).toBeVisible({timeout: 15_000});
    await expect
        .poll(async () => {
            const box = await image.boundingBox();
            return box === null ? undefined : Math.round((box.width / box.height) * 10);
        })
        .toBe(20);
    await image.click();
    await expect(page.getByRole("dialog").getByText("wide.png").first()).toBeVisible();
});
