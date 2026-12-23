import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {get_channel_id, move_message, move_messages, send_channel_message} from "./zulip_api.ts";

// Desdemona is an owner, who may move messages between topics.
test.use({user_email: "desdemona@zulip.com"});

test("links to a renamed topic and a moved message still lead to them", async ({
    page,
    me,
    othello,
}) => {
    const old_topic = unique_topic("old name");
    const new_topic = unique_topic("new name");
    const message_id = await send_channel_message(
        othello,
        {channel: CHANNEL, topic: old_topic},
        "Moved along.",
    );
    // The server may keep a message under its old topic that is moved
    // before it is done sending it, so this waits until the message shows.
    await open_topic(page, me, old_topic);
    await expect(page.locator(".message-row")).toContainText("Moved along.");
    await page.goto("about:blank");
    await move_messages(me, message_id, new_topic);
    const channel_id = await get_channel_id(me, CHANNEL);
    const old_link = `/#narrow/channel/${channel_id}-${CHANNEL}/topic/${encodeURIComponent(old_topic)}`;
    const topic_name = page.locator(".message-feed .recipient-header-topic").first();
    for (const operator of ["with", "near"]) {
        await page.goto("/#inbox");
        await page.goto(`${old_link}/${operator}/${message_id}`);
        await expect(topic_name).toHaveText(new_topic);
        await expect(page).toHaveURL(
            new RegExp(
                `/topic/${new_topic.replaceAll(" ", ".20")}/${operator}/${message_id}$`,
                "u",
            ),
        );
    }
});

test("the address of an open topic keeps working after it is moved", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("address");
    const place = {channel: CHANNEL, topic};
    const first_id = await send_channel_message(othello, place, "This one stays.");
    await open_topic(page, me, topic);
    await expect(page.locator(".message-row")).toHaveCount(1);
    await page.keyboard.press("r");
    await page.getByRole("textbox", {name: /Message/u}).fill("This one goes.");
    await page.getByRole("button", {name: "Send", exact: true}).click();
    await expect(page).toHaveURL(/\/with\/\d+$/u);
    const own_id = Number(page.url().split("/").at(-1));
    await send_channel_message(othello, place, "This one stays, too.");
    await expect(page.locator(".message-row")).toHaveCount(3);
    await move_message(me, own_id, unique_topic("elsewhere"));
    await expect(page.locator(".message-row")).toHaveCount(2);
    await expect(page).not.toHaveURL(new RegExp(`/with/${own_id}$`, "u"));
    const link_id = Number(page.url().split("/").at(-1));
    expect(link_id).toBeGreaterThan(first_id);
});
