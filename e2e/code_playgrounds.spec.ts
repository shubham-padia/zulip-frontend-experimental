import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {add_playground, delete_playground, dev_login, send_channel_message} from "./zulip_api.ts";

test.use({user_email: "hamlet@zulip.com"});

test("a code block opens in its language's playgrounds, which follow events", async ({
    page,
    context,
    me,
}) => {
    const iago = await dev_login("iago@zulip.com");
    // A language no other test uses, which the server tags as written.
    const language = `e2elang${Date.now().toString(36)}`;
    const topic = unique_topic("playground");
    await send_channel_message(me, {channel: CHANNEL, topic}, `\`\`\`${language}\nx = 1\n\`\`\``);
    await open_topic(page, me, topic);
    const code = page.locator(".message-feed .codehilite").first();
    await expect(code.locator(".copy-code-button")).toHaveCount(1);
    await expect(code.locator(".playground-link-button")).toHaveCount(0);

    // The playgrounds' sites do not exist; the new tabs stay on the
    // URL they open instead of an error page.
    await context.route("https://*.example.com/**", async (route) => {
        await route.fulfill({body: ""});
    });
    const playground_ids: number[] = [];
    try {
        playground_ids.push(
            await add_playground(iago, {
                name: "Tutor",
                pygments_language: language,
                url_template: "https://tutor.example.com/visualize{#code}",
            }),
        );
        await code.hover();
        const single = code.getByRole("button", {name: "View in Tutor"});
        await expect(single).toBeVisible();
        const [tab] = await Promise.all([context.waitForEvent("page"), single.click()]);
        expect(tab.url()).toBe("https://tutor.example.com/visualize#x%20=%201%0A");
        await tab.close();

        playground_ids.push(
            await add_playground(iago, {
                name: "Sandbox",
                pygments_language: language,
                url_template: "https://sandbox.example.com/run{?code}",
            }),
        );
        await code.hover();
        await code.getByRole("button", {name: "View in playground"}).click();
        const menu = page.getByRole("menu", {name: "View in playground"});
        await expect(menu.getByRole("menuitem")).toHaveText(["View in Tutor", "View in Sandbox"]);
        await expect(menu.getByRole("menuitem", {name: "View in Sandbox"})).toHaveAttribute(
            "href",
            "https://sandbox.example.com/run?code=x%20%3D%201%0A",
        );
        await page.keyboard.press("Escape");
        await expect(menu).toBeHidden();
    } finally {
        for (const id of playground_ids) {
            await delete_playground(iago, id);
        }
    }
    await expect(code.locator(".playground-link-button")).toHaveCount(0);
});
