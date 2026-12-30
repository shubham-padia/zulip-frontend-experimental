import {CHANNEL, expect, open_topic, test, unique_name, unique_topic} from "./fixtures.ts";
import {
    archive_channel,
    create_private_channel,
    dev_login,
    get_channel_messages,
    send_channel_message,
    set_moderation_request_channel,
} from "./zulip_api.ts";

test.use({user_email: "cordelia@zulip.com"});

test("the message's menu reports the message to the moderators", async ({page, me, othello}) => {
    const iago = await dev_login("iago@zulip.com");
    const reports = unique_name("reports ");
    const channel_id = await create_private_channel(iago, reports, []);
    await set_moderation_request_channel(iago, channel_id);
    try {
        const topic = unique_topic("report");
        const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Buy!");
        await open_topic(page, me, topic);
        const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
        const menu = page.locator(".message-menu");
        const report = async (reason: string): Promise<void> => {
            await row.hover();
            await row.getByRole("button", {name: "Message actions"}).click();
            await menu.getByRole("menuitem", {name: "Report message"}).click();
            await menu.getByRole("menuitemradio", {name: reason}).click();
        };

        await report("Spam");
        // The menu keeps its size and place, so that nothing moves away
        // from under the pointer.
        const reason = menu.getByRole("menuitemradio", {name: "Spam"});
        const box = await reason.boundingBox();
        await menu.getByRole("menuitemradio", {name: "Harassment"}).click();
        expect(await reason.boundingBox()).toEqual(box);
        await menu.getByText("Send", {exact: true}).locator("visible=true").click();
        await expect(menu.getByText("The moderators have it.")).toBeVisible();
        await menu.getByRole("menuitem", {name: "Close"}).click();
        await expect(menu).toHaveCount(0);

        // With the keyboard alone, from the reason on.
        await report("Other reason");
        await page.keyboard.type("Again and again");
        await page.keyboard.press("Tab");
        await page.keyboard.press("Enter");
        await expect(menu.getByText("The moderators have it.")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(menu).toHaveCount(0);

        const contents = await get_channel_messages(iago, reports);
        expect(contents.filter((content) => content.includes("Harassment"))).toHaveLength(1);
        expect(contents.filter((content) => content.includes("Again and again"))).toHaveLength(1);
    } finally {
        await set_moderation_request_channel(iago, -1);
        await archive_channel(iago, channel_id);
    }
});
