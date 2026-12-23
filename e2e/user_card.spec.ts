import * as z from "zod/mini";

import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {dev_login, send_channel_message, send_direct_message} from "./zulip_api.ts";

test.use({user_email: "shiva@zulip.com", viewport: {width: 1440, height: 900}});

test("the user card's actions work from a message and from a mention", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("user card actions");
    await send_channel_message(
        othello,
        {channel: CHANNEL, topic},
        `Ask @**${me.full_name}** about it`,
    );
    await open_topic(page, me, topic);
    const message = page.locator(".message-row", {hasText: "about it"});
    const textarea = page.getByRole("textbox", {name: "Message"});

    // u shows the selected message's sender's card, and closes it. The
    // click also opens the compose box, which Esc closes.
    await message.click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("u");
    const card = page.getByRole("dialog", {name: othello.full_name});
    await expect(card).toBeVisible();
    await expect(card.getByRole("menuitem", {name: /Send direct message/})).toHaveAttribute(
        "data-tooltip-hotkey",
        "Shift R",
    );
    await page.keyboard.press("u");
    await expect(card).toBeHidden();

    // "Reply mentioning user" replies to the message with a mention.
    await message.locator(".message-sender-name").click();
    await card.getByRole("menuitem", {name: "Reply mentioning user"}).click();
    await expect(card).toBeHidden();
    await expect(textarea).toBeFocused();
    await expect(textarea).toHaveValue(`@**${othello.full_name}** `);
    await page.keyboard.press("Escape");

    // "Send direct message" opens the box to the user, in this view.
    await message.locator(".message-avatar").click();
    await card.getByRole("menuitem", {name: /Send direct message/}).click();
    await expect(page.locator(".pill", {hasText: othello.full_name})).toBeVisible();
    await expect(page).toHaveURL(/topic/);
    await page.keyboard.press("Escape");

    // A mention opens the mentioned user's card.
    await message.locator(".message-content .user-mention").click();
    const my_card = page.getByRole("dialog", {name: me.full_name});
    await expect(my_card).toBeVisible();
    await expect(my_card.getByRole("menuitem", {name: "Edit your profile"})).toBeVisible();
    await my_card.getByRole("menuitem", {name: "View messages sent"}).click();
    await expect(page).toHaveURL(/#narrow\/sender\//);
});

test("the user card marks a guest, and fetches presence the client lacks", async ({page, me}) => {
    const polonius = await dev_login("polonius@zulip.com");
    // Consecutive messages of one sender show the avatar once, so the
    // guest's note follows one of the user's own.
    await send_direct_message(me, [polonius.user_id], "A question");
    const note_id = await send_direct_message(polonius, [me.user_id], "A guest's note");
    // Register leaves out the guest's presence, as for a user last
    // active over a year ago, and the card's request waits until the
    // test lets it answer.
    await page.route("**/json/register", async (route) => {
        const response = await route.fetch();
        const body = z
            .looseObject({presences: z.optional(z.record(z.string(), z.unknown()))})
            .parse(await response.json());
        if (body.presences !== undefined) {
            Reflect.deleteProperty(body.presences, String(polonius.user_id));
        }
        await route.fulfill({response, json: body});
    });
    const {promise: answered, resolve: answer} = Promise.withResolvers<undefined>();
    await page.route(`**/json/users/${polonius.user_id}/presence`, async (route) => {
        await answered;
        const now = Math.floor(Date.now() / 1000);
        await route.fulfill({
            json: {
                result: "success",
                msg: "",
                server_timestamp: now,
                presence: {active_timestamp: now - 5 * 60, idle_timestamp: now - 5 * 60},
            },
        });
    });
    await page.goto(`/#narrow/dm/${polonius.user_id}-${encodeURIComponent(polonius.full_name)}`);
    await page.locator(`.message-row[data-message-id="${note_id}"] .message-avatar`).click();
    const card = page.getByRole("dialog", {name: polonius.full_name});
    await expect(card.locator(".user-card-name")).toContainText("(guest)");
    await expect(card.locator(".user-card-avatar-guest")).toBeVisible();
    await expect(card.locator(".user-card-last-seen")).toHaveText("Loading…");
    answer(undefined);
    await expect(card.locator(".user-card-last-seen")).toHaveText("Active 5 minutes ago");
});
