import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {send_channel_message} from "./zulip_api.ts";

test.use({user_email: "cordelia@zulip.com"});

// Taller than any cutoff: 80 paragraphs.
const LONG_CONTENT = Array.from({length: 80}, (_, index) => `Line ${index + 1}.`).join("\n\n");

test("condenses a long message, with Show more and Show less", async ({page, me, othello}) => {
    const topic = unique_topic("condense");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, LONG_CONTENT);
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    const clip = row.locator(".message-length-clip");
    await expect(clip).toHaveClass(/message-length-condensed/);
    await expect(row.getByText("Line 80.")).not.toBeInViewport();
    await row.getByRole("button", {name: "Show more"}).click();
    await expect(clip).not.toHaveClass(/message-length-condensed/);
    await row.getByRole("button", {name: "Show less"}).click();
    await expect(clip).toHaveClass(/message-length-condensed/);
});
