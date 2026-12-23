import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {send_channel_message} from "./zulip_api.ts";

test.use({user_email: "AARON@zulip.com"});

test("shows an uploaded image in its proportions, and opens it", async ({page, me}) => {
    const topic = unique_topic("image");
    await send_channel_message(me, {channel: CHANNEL, topic}, "Start of the topic.");
    await open_topic(page, me, topic);
    await expect(page.locator(".message-row")).toHaveCount(1);
    await page.keyboard.press("r");
    const buffer = await page.screenshot({clip: {x: 0, y: 0, width: 600, height: 300}});
    await page.locator(".compose-file-input").setInputFiles([
        {name: "wide.png", mimeType: "image/png", buffer},
        {name: "other.png", mimeType: "image/png", buffer},
    ]);
    await expect(page.getByRole("textbox", {name: "Message"})).toHaveValue(
        /\/user_uploads\/[^]*\/user_uploads\//,
    );
    await page.getByRole("button", {name: "Send", exact: true}).click();

    // The server's own rendering, once it has the thumbnails, which it
    // may finish in any order.
    const images = page.locator(
        ".message-thumbnail-gallery img.inline-image[src^='/user_uploads/thumbnail/']",
    );
    await expect(images).toHaveCount(2, {timeout: 15_000});
    const image = images.first();
    await expect
        .poll(async () => {
            const box = await image.boundingBox();
            return box === null ? undefined : Math.round((box.width / box.height) * 10);
        })
        .toBe(20);
    await image.click();
    await expect(page.getByRole("dialog").getByText("wide.png").first()).toBeVisible();

    // The current picture's mark makes way for the focus ring, also in
    // a high contrast theme.
    const current = page.locator(".lightbox-media-list-item[aria-current]");
    for (const forcedColors of ["none", "active"] as const) {
        await page.emulateMedia({forcedColors});
        await current.evaluate((element: HTMLElement) => {
            element.blur();
        });
        await expect(current).toHaveCSS("outline-style", "solid");
        const mark = await current.evaluate((element) => getComputedStyle(element).outlineColor);
        await page.keyboard.press("Shift+Tab");
        await current.focus();
        await expect(current).not.toHaveCSS("outline-color", mark);
    }
});
