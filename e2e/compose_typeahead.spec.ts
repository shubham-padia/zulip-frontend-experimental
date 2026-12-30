import type {Page} from "@playwright/test";

import {CHANNEL, expect, open_new_topic, open_topic, test, unique_topic} from "./fixtures.ts";
import {send_channel_message} from "./zulip_api.ts";

test.use({user_email: "iago@zulip.com"});

function message_field(page: Page): ReturnType<Page["getByRole"]> {
    return page.getByRole("textbox", {name: "Message"});
}

test("opens mentions at the cursor and picks with the keyboard", async ({page, me, othello}) => {
    await open_new_topic(page, me, unique_topic("typeahead mention"));
    const textarea = message_field(page);
    const before = "A fairly long line of text before the mention, ";
    await textarea.fill(before);
    await textarea.pressSequentially("@othel");
    const listbox = page.getByRole("listbox", {name: "Suggestions"});
    const option = listbox.getByRole("option", {name: new RegExp(othello.full_name)});
    await expect(option).toBeVisible();
    await expect(option).toHaveAttribute("aria-selected", "true");

    // The list opens above the cursor's line, from the cursor's left.
    const field = (await textarea.boundingBox())!;
    const menu = (await page.locator(".compose-typeahead").boundingBox())!;
    expect(menu.x).toBeGreaterThan(field.x + 200);
    expect(menu.y + menu.height).toBeLessThanOrEqual(field.y + 12);

    // Shift+Enter picks too, rather than breaking the line.
    await textarea.press("Shift+Enter");
    await expect(listbox).toHaveCount(0);
    await expect(textarea).toHaveValue(`${before}@**${othello.full_name}** `);

    await textarea.pressSequentially("@_othel");
    await expect(page.getByText("This silent mention won't trigger notifications.")).toBeVisible();
    await textarea.press("Tab");
    await expect(textarea).toHaveValue(
        `${before}@**${othello.full_name}** @_**${othello.full_name}** `,
    );
});

test("suggests the people of the topic first", async ({page, me, othello}) => {
    const topic = unique_topic("typeahead sections");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "What do you think?");
    await open_topic(page, me, topic);
    await expect(page.getByText("What do you think?")).toBeVisible();
    await page.keyboard.press("r");
    const textarea = message_field(page);
    await textarea.pressSequentially("@");
    const listbox = page.getByRole("listbox", {name: "Suggestions"});
    await expect(listbox.getByRole("group").first()).toHaveAccessibleName("In this topic");
    await expect(
        listbox.getByRole("group", {name: "In this topic"}).getByRole("option"),
    ).toHaveText([othello.full_name]);

    // Up goes to the last one, and down again to the first, with its
    // heading.
    await textarea.press("ArrowUp");
    await expect(listbox.getByRole("option").last()).toBeInViewport({ratio: 1});
    await textarea.press("ArrowDown");
    await expect(listbox.getByText("In this topic")).toBeInViewport({ratio: 1});
    await textarea.press("Enter");
    await expect(textarea).toHaveValue(`@**${othello.full_name}** `);
});

test("links a channel, then one of its topics", async ({page, me}) => {
    const topic = unique_topic("typeahead link");
    await open_new_topic(page, me, topic);
    const textarea = message_field(page);
    await textarea.pressSequentially(`See #${CHANNEL.slice(0, 4)}`);
    await expect(page.getByRole("option", {name: new RegExp(`^${CHANNEL}`)})).toBeVisible();
    // ">" picks the channel and goes on with its topics.
    await textarea.press(">");
    await expect(textarea).toHaveValue(`See #**${CHANNEL}**`);
    await expect(page.getByRole("option", {name: /link to channel/})).toBeVisible();
    await textarea.pressSequentially(topic);
    await expect(page.getByRole("option", {name: topic, exact: true})).toBeVisible();
    await textarea.press("Enter");
    await expect(textarea).toHaveValue(`See #**${CHANNEL}>${topic}** `);
});

test("inserts emoji, slash commands and code block languages", async ({page, me}) => {
    await open_new_topic(page, me, unique_topic("typeahead kinds"));
    const textarea = message_field(page);
    await textarea.pressSequentially("Nice :octop");
    await expect(page.getByRole("option", {name: "octopus"})).toBeVisible();
    await textarea.press("Enter");
    await expect(textarea).toHaveValue("Nice :octopus: ");

    await textarea.fill("");
    await textarea.pressSequentially("/po");
    await textarea.press("Enter");
    await expect(textarea).toHaveValue("/poll Question");
    expect(
        await textarea.evaluate((field: HTMLTextAreaElement) =>
            field.value.slice(field.selectionStart, field.selectionEnd),
        ),
    ).toBe("Question");

    await textarea.fill("");
    await textarea.pressSequentially("```pyth");
    await expect(page.getByRole("option").first()).toHaveText("python");
    await textarea.press("Enter");
    await expect(textarea).toHaveValue("```python\n\n```");
});

test("closes when a click moves the cursor away", async ({page, me}) => {
    await open_new_topic(page, me, unique_topic("typeahead click"));
    const textarea = message_field(page);
    await textarea.pressSequentially("Hello @oth");
    const listbox = page.getByRole("listbox", {name: "Suggestions"});
    await expect(listbox).toBeVisible();
    const field = (await textarea.boundingBox())!;
    // At the start of the first line.
    await page.mouse.click(field.x + 4, field.y + 16);
    await expect(listbox).toHaveCount(0);
    await textarea.press("End");
    await expect(listbox).toBeVisible();
    await textarea.press("Escape");
    await expect(listbox).toHaveCount(0);
    await expect(textarea).toHaveValue("Hello @oth");
});

test("moves through the emoji picker with the keyboard", async ({page, me}) => {
    await open_new_topic(page, me, unique_topic("typeahead picker"));
    const textarea = message_field(page);
    await textarea.fill("Look");
    const button = page.getByRole("button", {name: "Add emoji", exact: true});
    await button.click();
    const picker = page.getByRole("dialog", {name: "Emoji picker"});
    const filter = picker.getByRole("textbox", {name: "Filter emoji"});
    await expect(filter).toBeFocused();

    // A category far down fills as its tab scrolls to it.
    await picker.getByRole("button", {name: "Flags"}).click();
    await expect(
        picker.getByRole("group", {name: "Flags"}).getByRole("button").first(),
    ).toBeVisible();

    // Typing in the grid goes to the filter.
    await filter.press("ArrowDown");
    await page.keyboard.type("octop");
    await expect(filter).toBeFocused();
    await expect(filter).toHaveValue("octop");
    await filter.press("ArrowDown");
    await expect(picker.getByRole("button", {name: "octopus", exact: true})).toBeFocused();
    await expect(picker.locator(".emoji-picker-showcase-name")).toHaveText("octopus");
    await page.keyboard.press("Enter");
    await expect(picker).toHaveCount(0);
    await expect(textarea).toHaveValue("Look :octopus: ");

    await button.click();
    await expect(filter).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(picker).toHaveCount(0);
    await expect(button).toBeFocused();
});

test("the @ button offers people to mention", async ({page, me}) => {
    await open_new_topic(page, me, unique_topic("mention button"));
    const message = page.getByRole("textbox", {name: "Message"});
    await message.fill("ask");
    await page.getByRole("button", {name: "Mention someone"}).click();
    await expect(message).toBeFocused();
    await message.pressSequentially("Corde");
    await page.getByRole("option", {name: /^Cordelia/}).click();
    await expect(message).toHaveValue("ask @**Cordelia, Lear's daughter** ");
});

test("typing <time opens the time picker", async ({page, me}) => {
    await open_new_topic(page, me, unique_topic("time typeahead"));
    const message = page.getByRole("textbox", {name: "Message"});
    await message.click();
    await message.pressSequentially("See you at <time");
    await page.getByRole("option", {name: "Mention a time-zone-aware time"}).click();
    const picker = page.getByRole("dialog", {name: "Add global time"});
    await expect(picker).toBeVisible();
    await picker.getByRole("button", {name: "Confirm"}).click();
    await expect(message).toHaveValue(/^See you at <time:[^>]+> $/);
    await expect(message).toBeFocused();
    await page.keyboard.type("then");
    await expect(message).toHaveValue(/> then$/);
});

test("the code button offers languages for a new code block", async ({page, me}) => {
    await open_new_topic(page, me, unique_topic("typeahead code"));
    const textarea = message_field(page);
    await textarea.press("Control+Shift+C");
    await expect(textarea).toHaveValue("```\n\n```");
    const listbox = page.getByRole("listbox", {name: "Suggestions"});
    await expect(listbox).toBeVisible();
    await textarea.pressSequentially("pyth");
    await expect(listbox.getByRole("option").first()).toHaveText(/^python/);
    await textarea.press("Enter");
    await expect(textarea).toHaveValue(/^```python\n/);
});

for (const size of [
    {width: 360, height: 700},
    {width: 1000, height: 420},
]) {
    test(`suggestions fit in a window of ${size.width} by ${size.height}`, async ({page, me}) => {
        await open_new_topic(page, me, unique_topic("typeahead fits"));
        await page.setViewportSize(size);

        const topic = page.getByRole("combobox", {name: "Topic"});
        await topic.fill("t");
        const first_topic = page.getByRole("listbox", {name: "Topics"}).getByRole("option").first();
        await expect(first_topic).toBeInViewport({ratio: 1});

        const textarea = message_field(page);
        await textarea.fill("");
        await textarea.pressSequentially("@");
        const first_person = page
            .getByRole("listbox", {name: "Suggestions"})
            .getByRole("option")
            .first();
        await expect(first_person).toBeInViewport({ratio: 1});
    });
}
