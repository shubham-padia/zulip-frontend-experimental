import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {add_reaction, dev_login, send_channel_message} from "./zulip_api.ts";

test.use({user_email: "hamlet@zulip.com", viewport: {width: 1280, height: 900}});

test("names who reacted, and toggles reactions from pills and hotkeys", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("reactions");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "React.");
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    const pills = row.getByRole("group", {name: "Reactions"}).getByRole("button");
    const tooltip = page.locator(".tooltip");

    // Another user's reaction comes in live, with their name.
    await expect(row).toBeVisible();
    await add_reaction(othello, message_id, "octopus");
    await expect(pills).toHaveCount(1);
    await expect(pills).toHaveAttribute("aria-pressed", "false");
    await expect(pills.locator(".message-reaction-count")).toHaveText(
        "Othello, the Moor of Venice",
    );
    await pills.hover();
    await expect(tooltip).toHaveText("Othello, the Moor of Venice reacted with :octopus:");

    // A click adds the user's own vote, and hides the tooltip. The
    // pill ignores more presses until the server answers.
    const answered = page.waitForResponse(`**/json/messages/${message_id}/reactions`);
    await pills.click();
    await answered;
    await expect(tooltip).toHaveCount(0);
    await expect(pills).toHaveAttribute("aria-pressed", "true");
    await expect(pills.locator(".message-reaction-count")).toHaveText(
        "Othello, the Moor of Venice, You",
    );
    await expect(pills).toHaveAccessibleName(
        "You (click to remove) and Othello, the Moor of Venice reacted with :octopus:",
    );

    // = toggles the first reaction and + a thumbs up, on the
    // selected message. The click also opens the compose box, which
    // Esc closes.
    await row.locator(".message-body").click();
    await page.keyboard.press("Escape");
    const removed = page.waitForResponse(`**/json/messages/${message_id}/reactions*`);
    await page.keyboard.press("=");
    await expect(pills).toHaveAttribute("aria-pressed", "false");
    await removed;
    // The server can cache a message without one of two reactions that
    // come at the same time.
    const added = page.waitForResponse(`**/json/messages/${message_id}/reactions`);
    await page.keyboard.press("+");
    await added;
    await expect(pills).toHaveCount(2);
    await expect(pills.nth(1)).toHaveAttribute("aria-pressed", "true");
    await expect(pills.nth(1).locator(".message-reaction-count")).toHaveText("You");

    // With more than three reactions, the pills count them.
    const iago = await dev_login("iago@zulip.com");
    await add_reaction(iago, message_id, "octopus");
    await add_reaction(iago, message_id, "+1");
    await expect(pills.locator(".message-reaction-count")).toHaveText(["2", "2"]);

    // The server kept the user's reaction.
    await page.reload();
    await expect(pills.nth(1)).toHaveAttribute("aria-pressed", "true", {timeout: 15_000});
});

test("adds and removes reactions from the reaction picker", async ({page, me, othello}) => {
    const topic = unique_topic("picker");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Pick.");
    await add_reaction(othello, message_id, "tada");
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    const pills = row.getByRole("group", {name: "Reactions"}).getByRole("button");
    await expect(pills).toHaveCount(1);

    // The button after the pills opens the picker; Shift keeps it
    // open, and the user's reactions are marked in it.
    await row.hover();
    await row.locator(".message-add-reaction").click();
    const picker = page.locator(".message-reaction-picker");
    await picker.getByRole("textbox").fill("octopus");
    const answered = page.waitForResponse(`**/json/messages/${message_id}/reactions`);
    await picker.getByRole("button", {name: "octopus"}).click({modifiers: ["Shift"]});
    await expect(pills).toHaveCount(2);
    await answered;
    await expect(picker.getByRole("button", {name: "octopus"})).toHaveAttribute(
        "aria-pressed",
        "true",
    );
    await picker.getByRole("button", {name: "octopus"}).click();
    await expect(picker).toHaveCount(0);
    await expect(pills).toHaveCount(1);
});
