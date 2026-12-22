import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {send_channel_message} from "./zulip_api.ts";

test.use({user_email: "shiva@zulip.com"});

test("an upload goes on after the connection was lost", async ({page, context, me}) => {
    const topic = unique_topic("large upload");
    await send_channel_message(me, {channel: CHANNEL, topic}, "Files:");
    await open_topic(page, me, topic);
    await expect(page.locator(".message-feed").getByText("Files:")).toBeVisible();
    await page.keyboard.press("r");
    const textarea = page.getByRole("textbox", {name: "Message"});
    await expect(textarea).toBeFocused();

    let patches = 0;
    await page.route("**/api/v1/tus/**", async (route) => {
        if (route.request().method() === "PATCH") {
            patches += 1;
            if (patches === 1) {
                await context.setOffline(true);
                await route.abort("internetdisconnected");
                return;
            }
        }
        await route.continue();
    });
    // More than POST /user_uploads takes on a real server.
    await page.locator(".compose-file-input").setInputFiles({
        name: "big file.txt",
        mimeType: "text/plain",
        buffer: Buffer.alloc(24 * 1024 * 1024, "a"),
    });
    await expect(textarea).toHaveValue(/Uploading big file\.txt/);
    await expect.poll(() => patches).toBe(1);
    await context.setOffline(false);
    await expect(textarea).toHaveValue(/\[big file\.txt\]\(\/user_uploads\/.*\)/, {
        timeout: 30_000,
    });
    expect(patches).toBeGreaterThan(1);
});
