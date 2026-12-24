import {CHANNEL, expect, open_new_topic, test, unique_topic} from "./fixtures.ts";
import {create_channel_draft, delete_draft, get_channel_id, get_drafts} from "./zulip_api.ts";

test.use({user_email: "prospero@zulip.com", viewport: {width: 1440, height: 900}});

test("saves a draft on close, syncs it, restores it and deletes it", async ({page, me}) => {
    const topic = unique_topic("drafts");
    await open_new_topic(page, me, topic);

    const content = `A draft for ${topic}`;
    const textarea = page.getByRole("textbox", {name: "Message"});
    await textarea.fill(content);
    await textarea.press("Escape");
    await expect(page.locator(".draft-saved-notice")).toHaveText("Saved as draft");

    // The draft reaches the server once typing pauses.
    await expect
        .poll(async () => (await get_drafts(me)).filter((draft) => draft.topic === topic))
        .toMatchObject([{type: "stream", content}]);

    await page.keyboard.press("d");
    await expect(page).toHaveURL(/#drafts$/);
    const card = page.locator(".draft-card", {hasText: content});
    await expect(card.locator(".recipient-header-topic")).toHaveText(topic);
    // The drafts of the conversation the user came from come first.
    await expect(page.locator(".drafts-group-heading").first()).toHaveText(
        `Drafts from #${CHANNEL} > ${topic}`,
    );

    await card.getByRole("button", {name: "Restore"}).press("Enter");
    // Zulip's hash encoding writes a space as ".20".
    await expect(page).toHaveURL(new RegExp(`/topic/${topic.replaceAll(" ", ".20")}$`, "u"));
    await expect(textarea).toHaveValue(content);
    await expect(textarea).toBeFocused();
    await textarea.press("Escape");

    // A click on its text restores it too, and does not close the box
    // as a click beside the box does.
    await page.keyboard.press("d");
    await card.getByText(content).click();
    await expect(textarea).toHaveValue(content);
    await expect(textarea).toBeFocused();
    await textarea.press("Escape");

    await page.getByRole("button", {name: "More views"}).click();
    await page
        .getByRole("link", {name: /^Drafts/u})
        .first()
        .click();
    await page
        .locator(".draft-card", {hasText: content})
        .getByRole("button", {name: "Delete"})
        .click();
    await expect(page.locator(".drafts-toast")).toContainText("1 draft was deleted.");
    await expect(page.locator(".draft-card", {hasText: content})).toHaveCount(0);
    await expect
        .poll(async () => (await get_drafts(me)).filter((draft) => draft.topic === topic))
        .toEqual([]);
});

test("shows drafts from the user's other clients live", async ({page, me}) => {
    const topic = unique_topic("other client");
    const stream_id = await get_channel_id(me, CHANNEL);
    await page.goto("/#drafts");
    await expect(page.locator(".drafts-view")).toBeVisible();

    const draft_id = await create_channel_draft(me, {stream_id, topic}, "From another client");
    const card = page.locator(".draft-card", {hasText: "From another client"});
    await expect(card.locator(".recipient-header-topic")).toHaveText(topic);

    await delete_draft(me, draft_id);
    await expect(card).toHaveCount(0);
});

test("keeps a draft's time in its card beside a long topic", async ({page, me}) => {
    const topic = unique_topic("long").padEnd(60, "M");
    const stream_id = await get_channel_id(me, CHANNEL);
    const draft_id = await create_channel_draft(me, {stream_id, topic}, "To a long topic");
    // Narrow, with a mouse, whose headers give long names more room.
    await page.setViewportSize({width: 700, height: 800});
    await page.goto("/#drafts");
    const card = page.locator(".draft-card", {hasText: topic});
    const card_box = (await card.boundingBox())!;
    const time_box = (await card.locator(".draft-card-time").boundingBox())!;
    expect(time_box.width).toBeGreaterThan(20);
    expect(time_box.x + time_box.width).toBeLessThan(card_box.x + card_box.width);
    await delete_draft(me, draft_id);
});
