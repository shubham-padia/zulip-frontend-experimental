import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {send_channel_message} from "./zulip_api.ts";

test.use({user_email: "ZOE@zulip.com"});

test("a copied link to a message or topic pastes under its name", async ({page, context, me}) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const topic = unique_topic("links & <b>");
    await send_channel_message(me, {channel: CHANNEL, topic}, "Copy me");
    await open_topic(page, me, topic);

    async function copied(type: string): Promise<string> {
        return await page.evaluate(async (type) => {
            const [item] = await navigator.clipboard.read();
            const blob = await item!.getType(type);
            return await blob.text();
        }, type);
    }

    await page.locator(".message-feed .recipient-header").first().hover();
    await page.locator(".recipient-header-copy-link").first().click();
    await expect(page.getByText("Copied!")).toBeVisible();
    const url = await copied("text/plain");
    expect(url).toMatch(/\/#narrow\/channel\/[^/]+\/topic\/[^/]+$/);
    const html = await copied("text/html");
    expect(html).toContain(`href="${url}"`);
    expect(html).toContain(
        `#${CHANNEL} &gt; ${topic.replace("&", "&amp;").replace("<b>", "&lt;b&gt;")}</a>`,
    );

    // The hotkey for a message's link, with the message still selected
    // for the next hotkey.
    await page.keyboard.press("l");
    await expect(page.getByText("Message link copied!")).toBeVisible();
    expect(await copied("text/plain")).toMatch(/\/near\/\d+$/);
    expect(await copied("text/html")).toContain("@ 💬</a>");
    await page.keyboard.press("r");
    const textarea = page.getByRole("textbox", {name: "Message"});
    await expect(textarea).toBeFocused();
});
