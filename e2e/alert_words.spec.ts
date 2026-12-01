import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {add_alert_words, remove_alert_words, send_channel_message} from "./zulip_api.ts";

test.use({user_email: "cordelia@zulip.com"});

test("alert words are highlighted in messages, and update live", async ({page, me, othello}) => {
    const topic = unique_topic("alert words");
    // A word no other run uses, so that other tests see no highlights.
    const alert_word = `pancake${Date.now().toString(36)}`;
    await add_alert_words(me, [alert_word]);
    try {
        const message_id = await send_channel_message(
            othello,
            {channel: CHANNEL, topic},
            `Who wants a ${alert_word.toUpperCase()}? A ${alert_word}s stack is not one.`,
        );
        await open_topic(page, me, topic);

        const row = page.locator(`.message-row[data-message-id="${message_id}"]`);
        const highlights = row.locator(".message-content .alert-word");
        await expect(highlights).toHaveText([alert_word.toUpperCase()]);

        await remove_alert_words(me, [alert_word]);
        await expect(highlights).toHaveCount(0);
        await expect(row.locator(".message-content")).toContainText(
            `Who wants a ${alert_word.toUpperCase()}?`,
        );

        await add_alert_words(me, [alert_word]);
        await expect(highlights).toHaveText([alert_word.toUpperCase()]);
    } finally {
        await remove_alert_words(me, [alert_word]);
    }
});
