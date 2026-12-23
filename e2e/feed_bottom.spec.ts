import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {mark_as_read, send_channel_message} from "./zulip_api.ts";

test.use({user_email: "cordelia@zulip.com"});

test("the button to the next conversation is beside the last message", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("beside");
    const message_id = await send_channel_message(
        me,
        {channel: CHANNEL, topic},
        "A long message. ".repeat(40),
    );
    await mark_as_read(me, [message_id]);
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await expect(row).toBeVisible();
    await send_channel_message(
        othello,
        {channel: CHANNEL, topic: unique_topic("unread")},
        "Something to read next.",
    );

    const button = page.locator(".scroll-to-bottom-button-next");
    await expect(button).toBeVisible();
    await expect
        .poll(async () => {
            const row_box = (await row.boundingBox())!;
            const button_box = (await button.boundingBox())!;
            return button_box.x - row_box.x - row_box.width;
        })
        .toBeGreaterThanOrEqual(0);
});
