import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {
    type ZulipUser,
    dev_login,
    mark_all_as_read,
    send_channel_message,
    send_direct_message,
    set_user_muted,
} from "./zulip_api.ts";

// Unmutes the user, if a run that failed left them muted.
async function unmute(me: ZulipUser, user_id: number): Promise<void> {
    try {
        await set_user_muted(me, user_id, false);
    } catch {
        // The user was not muted.
    }
}

// Othello's view is used here only; other test files use Othello
// through the API, which his mutes do not affect.
test.use({user_email: "othello@zulip.com"});

test("muting a user from another client hides their messages live", async ({page, me}) => {
    const cordelia = await dev_login("cordelia@zulip.com");
    await unmute(me, cordelia.user_id);
    // The combined feed opens at the first unread message, which
    // earlier runs may have left.
    await mark_all_as_read(me);
    try {
        const topic = unique_topic("muted");
        const message_id = await send_channel_message(
            cordelia,
            {channel: CHANNEL, topic},
            "A message from Cordelia.",
        );
        await send_direct_message(cordelia, [me.user_id], "A private note from Cordelia.");
        await open_topic(page, me, topic);
        const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
        await expect(row).toContainText("A message from Cordelia.");
        await expect(row.locator(".message-sender-name")).toHaveText(cordelia.full_name);
        // The one-on-one conversation, not group ones with Cordelia.
        const dm_row = page
            .locator(".dm-row .row-name")
            .getByText(cordelia.full_name, {exact: true});
        await expect(dm_row).toHaveCount(1);

        await set_user_muted(me, cordelia.user_id, true);
        await expect(row.locator(".message-sender-name")).toHaveText("Muted user");
        await expect(row).toContainText("Message from a muted user.");
        await expect(row).not.toContainText("A message from Cordelia.");
        await expect(row.locator("img.message-avatar")).toHaveCount(0);
        await expect(dm_row).toHaveCount(0);

        await row.hover();
        await row.getByRole("button", {name: "Reveal message from muted user"}).click();
        await expect(row).toContainText("A message from Cordelia.");
        await expect(row.locator(".message-sender-name")).toHaveText(cordelia.full_name);
        await row.getByRole("button", {name: "Hide message from muted user"}).click();
        await expect(row).not.toContainText("A message from Cordelia.");

        // Direct messages with only muted users are left out of the
        // combined feed. It stays at the message while other tests
        // send theirs.
        await page.goto(`/#narrow/near/${message_id}`);
        const feed = page.locator(".message-feed");
        await expect(feed.locator(`.message-row[data-message-id="${message_id}"]`)).toContainText(
            "Message from a muted user.",
        );
        await expect(feed).not.toContainText("A private note from Cordelia.");

        await set_user_muted(me, cordelia.user_id, false);
        await expect(feed).toContainText("A private note from Cordelia.");
        await expect(feed).toContainText("A message from Cordelia.");
        await expect(dm_row).toHaveCount(1);
    } finally {
        await unmute(me, cordelia.user_id);
    }
});
