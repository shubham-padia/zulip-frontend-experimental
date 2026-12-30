import {type Locator, type Page, devices} from "@playwright/test";

import {CHANNEL, expect, open_topic, test, unique_name, unique_topic} from "./fixtures.ts";
import {
    add_reaction,
    archive_channel,
    create_channel,
    create_channel_draft,
    dev_login,
    dev_login_cookies,
    get_channel_id,
    mark_as_read,
    remove_subscriber,
    send_channel_message,
    send_direct_message,
    set_language,
    upload_image,
} from "./zulip_api.ts";

// A phone, in the installed Chrome rather than the device's own
// browser, which a test file cannot switch.
const phone = devices["iPhone 13"];
test.use({
    user_email: "imported-user@zulip.com",
    viewport: phone.viewport,
    userAgent: phone.userAgent,
    deviceScaleFactor: phone.deviceScaleFactor,
    isMobile: phone.isMobile,
    hasTouch: phone.hasTouch,
});

// Holds a finger on the element's middle, as Playwright has no long
// press of its own, and checks while_held before it lifts.
async function long_press(
    page: Page,
    element: Locator,
    while_held?: () => Promise<void>,
): Promise<void> {
    // Waits until the element stands still, since a message moves when its
    // reactions go away.
    await element.tap({trial: true});
    const box = await element.boundingBox();
    if (box === null) {
        throw new Error("The element is not visible.");
    }
    const point = {x: box.x + box.width / 2, y: box.y + box.height / 2};
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: [point]});
    await page.waitForTimeout(900);
    await while_held?.();
    await cdp.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
    await cdp.detach();
}

// Android's Back, which closes what lies over the page before it goes
// back in the history. The browser here has no such button, but closes
// the same things on an Esc that the page does not see.
async function press_android_back(page: Page): Promise<void> {
    const closed = await page.evaluateHandle(() => {
        const result = {something: false};
        const hide = (event: Event): void => {
            event.stopImmediatePropagation();
        };
        window.addEventListener("keydown", hide, {capture: true, once: true});
        document.addEventListener(
            "cancel",
            () => {
                result.something = true;
            },
            {capture: true, once: true},
        );
        return result;
    });
    await page.keyboard.press("Escape");
    if (!(await closed.evaluate(({something}) => something))) {
        await page.goBack();
    }
}

// Pulls a sheet down by its grip, over most of its height.
async function swipe_down(page: Page, sheet: Locator): Promise<void> {
    const box = (await sheet.boundingBox())!;
    const point = {x: box.x + box.width / 2, y: box.y + 8};
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: [point]});
    for (const part of [0.1, 0.3, 0.6]) {
        await cdp.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{x: point.x, y: point.y + box.height * part}],
        });
    }
    await cdp.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
    await cdp.detach();
}

// A sheet lies along the bottom of the window, across its width.
async function expect_sheet(page: Page, sheet: Locator): Promise<void> {
    await expect(sheet).toHaveClass(/\bpopover-sheet\b/);
    const viewport = page.viewportSize();
    expect(viewport).not.toBeNull();
    // Once it has slid up into place.
    await expect(async () => {
        const box = await sheet.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.x).toBe(0);
        expect(box!.width).toBe(viewport!.width);
        expect(Math.round(box!.y + box!.height)).toBe(viewport!.height);
    }).toPass();
    await expect(page.locator(".popover-sheet-scrim")).toBeVisible();
}

test("a long press opens a message's actions as a sheet, a tap does not", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("long press");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Hold me.");
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    const body = row.locator(".message-body");
    const control = row.locator(".message-control-menu");
    await expect(body).toHaveText("Hold me.");
    await expect(control).toHaveCSS("opacity", "0");

    const menu = page.locator(".message-menu");
    await body.tap();
    await long_press(page, body);
    await expect(menu).toBeVisible();
    // The sheet has all of the controls, which stay hidden behind it.
    await expect(control).toHaveCSS("opacity", "0");
    await expect_sheet(page, menu);
    // Lifting the finger does not choose the item under it.
    await expect(menu).toBeVisible();
    await expect(page).toHaveURL(/\/topic\//);

    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(page.locator(".popover-sheet-scrim")).toHaveCount(0);

    // A tap on an emoji reacts, and a second one takes it back.
    const reaction = row.locator(".message-reaction");
    const thumbs_up = menu.getByRole("menuitemcheckbox", {name: "+1"});
    await long_press(page, body);
    await thumbs_up.tap();
    await expect(menu).toBeHidden();
    await expect(reaction).toHaveCount(1);
    await expect(row).not.toHaveClass(/message-row-touch-controls/);
    await expect(row.locator(".message-add-reaction")).toHaveCSS("opacity", "1");
    // The reaction is large enough to tap.
    const tap_height = await reaction.evaluate((pill) =>
        Number.parseFloat(getComputedStyle(pill, "::after").height),
    );
    expect(tap_height).toBeGreaterThanOrEqual(44);
    await long_press(page, row.locator(".message-content"));
    await expect(thumbs_up).toBeChecked();
    await thumbs_up.tap();
    await expect(reaction).toHaveCount(0);

    // The sheet follows a finger that pulls it down.
    await long_press(page, body);
    await expect_sheet(page, menu);
    await swipe_down(page, menu);
    await expect(menu).toBeHidden();
});

test("who has read a message opens below its item in the sheet", async ({page, me, othello}) => {
    const topic = unique_topic("readers");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "Read me.");
    const hamlet = await dev_login("hamlet@zulip.com");
    await mark_as_read(hamlet, [message_id]);
    await open_topic(page, me, topic);
    await long_press(
        page,
        page.locator(`.message-feed .message-row[data-message-id="${message_id}"] .message-body`),
    );
    const menu = page.locator(".message-menu");
    const item = menu.getByRole("menuitem", {name: /^Read by \d+ of \d+$/});
    await item.tap();
    const reader = menu.getByRole("menuitem", {name: hamlet.full_name});
    await expect(reader).toBeVisible();
    const item_box = (await item.boundingBox())!;
    const reader_box = (await reader.boundingBox())!;
    expect(reader_box.y).toBeGreaterThanOrEqual(item_box.y + item_box.height);
    await item.tap();
    await expect(reader).toHaveCount(0);

    await item.tap();
    await reader.tap();
    await expect(menu).toHaveCount(0);
    await expect_sheet(page, page.locator(".user-card"));
});

test("forwards a message with one tap, and takes it back", async ({page, me, othello}) => {
    const topic = unique_topic("forward from");
    const destination = unique_topic("forward to");
    await send_channel_message(othello, {channel: CHANNEL, topic: destination}, "Here.");
    const message_id = await send_channel_message(
        othello,
        {channel: CHANNEL, topic},
        "Pass it on.",
    );
    await open_topic(page, me, topic);
    const body = page.locator(`.message-row[data-message-id="${message_id}"] .message-body`);
    const sheet = page.getByRole("dialog", {name: "Forward message"});
    const toast = page.locator(".toast");

    await long_press(page, body);
    await page.getByRole("menuitem", {name: "Forward message"}).tap();
    await expect(sheet).toContainText("Pass it on.");
    await sheet.getByRole("combobox").fill(destination);
    await sheet.getByRole("option", {name: destination}).tap();
    await expect(sheet).toBeHidden();
    await expect(toast).toContainText(`Sent to ${destination}`);
    await toast.getByRole("button", {name: "Open"}).tap();
    // The quote is folded, to its first line.
    const forwarded = page.locator('.message-feed .quote-source[data-preview="Pass it on."]');
    await expect(forwarded).toBeVisible();

    await open_topic(page, me, topic);
    await long_press(page, body);
    await page.getByRole("menuitem", {name: "Forward message"}).tap();
    await sheet.getByRole("option", {name: destination}).tap();
    await toast.getByRole("button", {name: "Undo"}).tap();
    await expect(toast).toBeHidden();
    await open_topic(page, me, destination);
    await expect(forwarded).toHaveCount(1);
});

test("the You tab opens help as a sheet, which a tap outside closes", async ({page}) => {
    await page.goto("/#inbox");
    await page.getByRole("button", {name: "You", exact: true}).tap();
    const you = page.getByRole("region", {name: "You", exact: true});
    await expect(you.getByRole("link", {name: "Settings"})).toBeVisible();
    await expect(you.getByRole("radio", {name: "Balanced"})).toBeChecked();
    await you.getByRole("button", {name: "Fine-tune"}).tap();
    await expect(you.getByRole("button", {name: "Increase font size"})).toBeVisible();
    await you.getByRole("button", {name: "Help"}).tap();
    const menu = page.locator(".navbar-menu:popover-open");
    await expect(menu).toBeVisible();
    await expect_sheet(page, menu);
    await expect(menu.getByRole("menuitem", {name: "Keyboard shortcuts"})).toBeVisible();

    await page.touchscreen.tap(20, 200);
    await expect(menu).toBeHidden();
    await expect(page.locator(".popover-sheet-scrim")).toHaveCount(0);

    // So does a swipe down, after which it opens in its place again.
    await you.getByRole("button", {name: "Help"}).tap();
    await expect_sheet(page, menu);
    await swipe_down(page, menu);
    await expect(menu).toBeHidden();
    await you.getByRole("button", {name: "Help"}).tap();
    await expect_sheet(page, menu);
});

test("a tap outside a sheet does not reach what is behind it", async ({page}) => {
    await page.goto("/#recent");
    const search = page.getByRole("button", {name: "Search", exact: true});
    const box = (await search.boundingBox())!;
    await page.locator(".recent-view .topics-filter-button").tap();
    const menu = page.locator(".view-menu");
    await expect_sheet(page, menu);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(menu).toBeHidden();
    await expect(page.locator(".search-window")).toHaveCount(0);
    await search.tap();
    await expect(page.locator(".search-window")).toBeVisible();
});

test("a swipe down closes the emoji pickers", async ({page, me, othello}) => {
    const topic = unique_topic("emoji sheets");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "React.");
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await long_press(page, row.locator(".message-body"));
    await page.locator(".message-menu").getByRole("menuitem", {name: "Add emoji reaction"}).tap();
    const reactions = page.locator(".message-reaction-picker");
    await expect_sheet(page, reactions);
    await swipe_down(page, reactions);
    await expect(reactions).toBeHidden();
    await expect(page.locator(".popover-sheet-scrim")).toHaveCount(0);

    await page.getByRole("button", {name: "Add emoji", exact: true}).tap();
    const picker = page.locator(".compose-emoji-picker");
    await expect_sheet(page, picker);
    await swipe_down(page, picker);
    await expect(picker).toBeHidden();
    await expect(page.locator(".popover-sheet-scrim")).toHaveCount(0);
});

test("back from a view that the You tab's page opened returns to it", async ({page}) => {
    await page.goto("/#inbox");
    await page.getByRole("button", {name: "You", exact: true}).tap();
    const you = page.getByRole("region", {name: "You", exact: true});
    await you.getByRole("link", {name: "Messages you sent"}).tap();
    await expect(page).toHaveURL(/#narrow\/sender\//);
    await expect(you).toBeHidden();
    await page.getByRole("link", {name: "Back", exact: true}).tap();
    await expect(page).toHaveURL(/#inbox$/);
    await expect(you).toBeVisible();
    await page.getByRole("navigation", {name: "Views"}).getByRole("link", {name: "Inbox"}).tap();
    await expect(you).toBeHidden();
});

test("the bar's back button goes back, or up from a first page", async ({page, me, othello}) => {
    const topic = unique_topic("back");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Back.");
    const channel_id = await get_channel_id(me, CHANNEL);
    const back = page.getByRole("link", {name: "Back", exact: true});

    await page.goto("/#inbox");
    await expect(back).toHaveCount(0);
    await page.locator(".inbox-row-link", {hasText: topic}).tap();
    await expect(page.locator(".message-body")).toHaveText("Back.");
    await back.tap();
    await expect(page).toHaveURL(/#inbox$/);

    // A topic opened from outside the app goes up to its channel.
    await page.goto("about:blank");
    await open_topic(page, me, topic);
    await expect(page.locator(".message-body")).toHaveText("Back.");
    await back.tap();
    await expect(page).toHaveURL(new RegExp(`#narrow/channel/${channel_id}-${CHANNEL}$`));
    await expect(back).toBeVisible();
});

test("leaving a search gives the bar back", async ({page, me, othello}) => {
    const topic = unique_topic("leave search");
    await send_channel_message(othello, {channel: CHANNEL, topic}, "Find me.");
    await page.goto(`/#narrow/channel/${await get_channel_id(me, CHANNEL)}`);
    const navbar = page.getByRole("banner");
    await navbar.getByRole("button", {name: "Search", exact: true}).tap();
    const input = page.getByRole("combobox", {name: "Search"});
    await input.fill(topic);
    await input.press("Shift+Enter");
    await expect(page).toHaveURL(/#narrow\/search\//);
    await expect(input).toBeHidden();

    // The search takes the place of the title, and a tap edits it.
    await navbar.getByRole("button", {name: `Search ${topic}`}).tap();
    await expect(input).toHaveValue(topic);
    await page.getByRole("dialog", {name: "Search"}).getByRole("button", {name: "Close"}).tap();
    await expect(input).toBeHidden();

    await page.goBack();
    await expect(navbar.getByRole("button", {name: "Actions"})).toBeVisible();
});

test("the tabs lead to the main views, and back leads to the list of channels", async ({page}) => {
    await page.goto("/#inbox");
    const tabs = page.getByRole("navigation", {name: "Views"});
    const heading = page.getByRole("banner").getByRole("heading", {level: 1});
    await expect(heading).toHaveText("Inbox");
    await tabs.getByRole("link", {name: "Mentions"}).tap();
    await expect(page).toHaveURL(/#narrow\/is\/mentioned$/);
    await expect(heading).toHaveText("Mentions");

    const channels = tabs.getByRole("button", {name: "Channels and topics"});
    await channels.tap();
    await expect(heading).toHaveText("Channels");
    const sidebar = page.locator(".left-sidebar");
    await expect(sidebar).toBeVisible();
    // The tab of the view under the list closes the list.
    await tabs.getByRole("link", {name: "Mentions"}).tap();
    await expect(sidebar).toBeHidden();

    await channels.tap();
    await sidebar.locator(".channel-row").first().tap();
    await expect(sidebar).toBeHidden();
    await expect(tabs).toBeHidden();
    await page.getByRole("link", {name: "Back", exact: true}).tap();
    await expect(sidebar).toBeVisible();
    await expect(heading).toHaveText("Channels");
});

test("back does not open settings again after they were closed", async ({page}) => {
    await page.goto("/#inbox");
    const tabs = page.getByRole("navigation", {name: "Views"});
    await tabs.getByRole("button", {name: "Channels and topics"}).tap();
    await page.locator(".left-sidebar .channel-row").first().tap();
    await expect(page).toHaveURL(/#narrow\/channel\//);
    // The address changes a moment before the app follows it.
    await expect(page.locator(".phone-bar-name")).toBeVisible();

    await page.goto("/#settings/profile");
    const settings = page.getByRole("dialog", {name: "Settings"});
    await expect(settings).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(settings).toBeHidden();
    await expect(page).toHaveURL(/#narrow\/channel\//);

    await page.getByRole("link", {name: "Back", exact: true}).tap();
    await expect(page).toHaveURL(/#inbox$/);
    await expect(page.locator(".left-sidebar")).toBeVisible();
    await expect(settings).toBeHidden();
});

test("the closed compose box shows under Mentions, but not under Inbox", async ({page}) => {
    await page.goto("/#narrow/is/mentioned");
    const compose = page.locator(".compose-area");
    await expect(page.getByRole("navigation", {name: "Views"})).toBeVisible();
    await expect(compose).toBeVisible();
    await page.goto("/#inbox");
    await expect(page.locator(".inbox-view")).toBeVisible();
    await expect(compose).toBeHidden();
});

test("the bar starts a new message, and shows the user list", async ({page}) => {
    await page.goto("/#inbox");
    const bar = page.getByRole("banner");
    await bar.getByRole("button", {name: "Users"}).tap();
    await expect(page.getByRole("complementary", {name: "Users"})).toBeVisible();
    await bar.getByRole("button", {name: "Back"}).tap();
    await expect(page.getByRole("complementary", {name: "Users"})).toBeHidden();

    await bar.getByRole("button", {name: "New message"}).tap();
    await expect(page.locator(".compose-box")).toBeVisible();
});

test("the filter of Recent conversations has room to type", async ({page}) => {
    await page.goto("/#recent");
    const filter = page.getByRole("textbox", {name: "Filter topics"});
    await filter.click();
    await expect(filter).toBeFocused();
    const box = await filter.boundingBox();
    expect(box?.width).toBeGreaterThan(200);
});

test("the edit form's buttons fit on one line", async ({page, me}) => {
    const topic = unique_topic("edit phone");
    await send_channel_message(me, {channel: CHANNEL, topic}, "Typo hree.");
    await open_topic(page, me, topic);
    await long_press(page, page.locator(".message-row .message-content"));
    await page.getByRole("menuitem", {name: "Edit message"}).tap();
    const buttons = page.locator(".message-edit-buttons");
    await expect(buttons.getByRole("button", {name: "Save"})).toBeVisible();
    const box = await buttons.boundingBox();
    expect(box?.height).toBeLessThan(50);
});

test("the menu adds the first reaction to a message", async ({page, me, othello}) => {
    const topic = unique_topic("first reaction");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "React.");
    await open_topic(page, me, topic);
    const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
    await long_press(page, row.locator(".message-body"));
    await page.getByRole("menuitem", {name: "Add emoji reaction"}).tap();
    await page.getByRole("dialog").getByRole("textbox").fill("tada");
    await page.keyboard.press("Enter");
    await expect(row.locator(".message-reaction")).toHaveAttribute("aria-pressed", "true");
});

test("a long press on a reaction shows who reacted, without taking it back", async ({
    page,
    me,
    othello,
}) => {
    const topic = unique_topic("long press reaction");
    const message_id = await send_channel_message(othello, {channel: CHANNEL, topic}, "React.");
    await add_reaction(me, message_id, "tada");
    await open_topic(page, me, topic);
    const reaction = page.locator(".message-reaction").first();
    await expect(reaction).toBeVisible();
    const tooltip = page.getByRole("tooltip");
    await long_press(page, reaction, async () => {
        await expect(tooltip).toBeVisible();
    });
    await expect(tooltip).toBeHidden();
    await expect(reaction).toHaveAttribute("aria-pressed", "true");
});

test("two fingers zoom an image in the media viewer", async ({page, me, othello}) => {
    const topic = unique_topic("pinch");
    const picture = await upload_image(othello, new Uint8Array(await page.screenshot()));
    await send_channel_message(othello, {channel: CHANNEL, topic}, picture);
    await open_topic(page, me, topic);
    await page.locator(".message-media-preview-image img").first().tap();
    const image = page.locator(".lightbox-image");
    await expect(image).toBeVisible();
    // The image has its size once it loaded. The full image can take
    // the preview's place meanwhile, which ends the wait with an error.
    await expect(async () => {
        await image.evaluate(async (element: HTMLImageElement) => element.decode());
    }).toPass();
    // All of it shows.
    await expect(image).toBeInViewport({ratio: 1});
    const before = await image.boundingBox();
    expect(before).not.toBeNull();

    const middle = {x: before!.x + before!.width / 2, y: before!.y + before!.height / 2};
    const fingers = (apart: number): {x: number; y: number}[] => [
        {x: middle.x - apart / 2, y: middle.y},
        {x: middle.x + apart / 2, y: middle.y},
    ];
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: fingers(50)});
    for (const apart of [75, 100, 150]) {
        await cdp.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: fingers(apart),
        });
    }
    await cdp.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
    await cdp.detach();

    await expect(async () => {
        const after = await image.boundingBox();
        expect(after!.width / before!.width).toBeCloseTo(3, 1);
        expect(after!.x + after!.width / 2).toBeCloseTo(middle.x, 0);
    }).toPass();
    // The page itself stays as it was.
    expect(await page.evaluate(() => window.visualViewport!.scale)).toBe(1);
});

test("a swipe goes to the next image in the media viewer", async ({page, me, othello}) => {
    const topic = unique_topic("swipe");
    const png = new Uint8Array(await page.screenshot());
    const pictures = [await upload_image(othello, png), await upload_image(othello, png)];
    await send_channel_message(othello, {channel: CHANNEL, topic}, pictures.join("\n"));
    await open_topic(page, me, topic);
    await page.locator(".message-media-preview-image img").first().tap();
    const viewer = page.getByRole("dialog", {name: "Media viewer"});
    await expect(viewer.getByText("1 of 2")).toBeAttached();
    const cdp = await page.context().newCDPSession(page);
    async function swipe(from_x: number, to_x: number): Promise<void> {
        await cdp.send("Input.dispatchTouchEvent", {
            type: "touchStart",
            touchPoints: [{x: from_x, y: 200}],
        });
        for (const part of [0.3, 0.6, 1]) {
            await cdp.send("Input.dispatchTouchEvent", {
                type: "touchMove",
                touchPoints: [{x: from_x + (to_x - from_x) * part, y: 205}],
            });
        }
        await cdp.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
    }
    await swipe(300, 120);
    await expect(viewer.getByText("2 of 2")).toBeAttached();
    // There is no third one.
    await swipe(300, 120);
    await expect(viewer.locator(".lightbox-image")).toHaveCSS(
        "transform",
        "matrix(1, 0, 0, 1, 0, 0)",
    );
    await swipe(120, 300);
    await expect(viewer.getByText("1 of 2")).toBeAttached();
    await cdp.detach();
});

test("a long press on a channel, a view or a tab opens its menu", async ({page}) => {
    await page.goto("/#inbox");
    await page.locator(".left-sidebar-toggle-button").tap();
    const menu = page.locator(".popover-menu:popover-open");
    for (const [pressed, item] of [
        [page.locator(".channel-row").first(), "Copy link to channel"],
        [page.locator(".phone-view", {hasText: "Starred messages"}), "starred message count"],
        [page.locator(".phone-tab", {hasText: "Recent"}), "Make recent conversations my home view"],
    ] as const) {
        await pressed.scrollIntoViewIfNeeded();
        await long_press(page, pressed);
        await expect(menu.getByRole("menuitem", {name: item})).toBeVisible();
        // The finger's lift did not follow the link.
        await expect(page).toHaveURL(/#inbox$/);
        await page.touchscreen.tap(200, 20);
        await expect(menu).toHaveCount(0);
    }
});

test("the channel with the newest message comes first", async ({page, othello, small_channel}) => {
    const topic = unique_topic("lunch");
    await page.goto("/#inbox");
    await page.locator(".left-sidebar-toggle-button").tap();
    const row = page.locator(".phone-channel-list .channel-row", {hasText: small_channel.name});
    await send_channel_message(othello, {channel: small_channel.name, topic}, "Who joins?");
    await expect(row).toContainText(`Othello in ${topic}`);
    await expect(row.locator(".unread-count")).toHaveText("1");

    // Other tests write elsewhere at the same time, so that another
    // channel may be first for a moment.
    await expect(async () => {
        await send_channel_message(othello, {channel: small_channel.name, topic}, "Anyone?");
        await expect(page.locator(".phone-channel-list .channel-row").first()).toContainText(
            small_channel.name,
            {timeout: 1000},
        );
    }).toPass();
    await row.tap();
    await expect(page.locator(".message-body", {hasText: "Who joins?"})).toBeVisible();
});

test("direct messages are one tap away in the Channels tab", async ({page, me, othello}) => {
    const text = unique_topic("last message");
    await send_direct_message(othello, [me.user_id], text);
    await page.goto("/#inbox");
    await page.locator(".left-sidebar-toggle-button").tap();
    await page.getByRole("tab", {name: "Direct messages"}).tap();
    const heading = page.getByRole("banner").getByRole("heading", {level: 1});
    await expect(heading).toHaveText("Direct messages");
    const size = page.viewportSize()!;
    await page.setViewportSize({...size, width: 320});
    expect(await heading.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
    await page.setViewportSize(size);
    const row = page.locator(".phone-dm").first();
    await expect(row).toContainText(text);
    await row.tap();
    await expect(page.locator(".message-body", {hasText: text})).toBeVisible();
    await page.getByRole("link", {name: "Back", exact: true}).tap();
    await expect(heading).toHaveText("Direct messages");

    await page.getByRole("button", {name: "Add", exact: true}).tap();
    await page.getByRole("menuitem", {name: "New direct message"}).tap();
    await expect(page.locator(".compose-open")).toBeVisible();
});

test("the sidebar's rows are tall enough to tap, and Channels fills the screen", async ({page}) => {
    await page.goto("/#inbox");
    await page.locator(".left-sidebar-toggle-button").tap();
    const row = page.locator(".left-sidebar .channel-row").first();
    await expect(row).toBeVisible();
    const row_box = await row.boundingBox();
    expect(row_box!.height).toBeGreaterThanOrEqual(36);

    await page.goto("/#channels/subscribed");
    const overlay = page.locator(".channels-overlay");
    await expect(overlay).toBeVisible();
    await expect(async () => {
        expect(await overlay.boundingBox()).toEqual({x: 0, y: 0, ...page.viewportSize()!});
    }).toPass();
});

test("the help overlay fills the screen, with its tabs in view", async ({page}) => {
    await page.goto("/#search-operators");
    const overlay = page.locator(".info-overlay");
    await expect(overlay).toBeVisible();
    await expect(async () => {
        expect(await overlay.boundingBox()).toEqual({x: 0, y: 0, ...page.viewportSize()!});
    }).toPass();
    const tabs = overlay.getByRole("tablist");
    expect(await tabs.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    await expect(overlay.getByRole("tab", {name: "Search filters"})).toBeFocused();
});

test("a feed wraps the name of a channel that is one long word", async ({page, me}) => {
    const name = unique_name("M".repeat(40));
    const channel_id = await create_channel(me, name);
    await send_channel_message(me, {channel: name, topic: "start"}, "First.");
    await page.goto(`/#narrow/channel/${channel_id}/topic/start`);
    await remove_subscriber(me, name, me);
    const banner = page.locator(".trailing-bookend");
    await expect(banner).toContainText(`Because you aren't subscribed to ${name}`);
    expect(await banner.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
    await archive_channel(me, channel_id);
});

test("shows the whole name of a recipient above another", async ({page}) => {
    const [hamlet, prospero] = await Promise.all([
        dev_login("hamlet@zulip.com"),
        dev_login("prospero@zulip.com"),
    ]);
    await page.goto(`/#narrow/dm/${hamlet.user_id},${prospero.user_id}`);
    await page.locator(".compose-closed-box, .compose-box").first().tap();
    const name = page.locator(".dm-recipient-field .pill-name").first();
    await expect(name).toHaveText("King Hamlet");
    expect(await name.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
});

test("the columns of Recent conversations keep apart with long names", async ({page, new_user}) => {
    await set_language(new_user, "de");
    await page.context().addCookies(await dev_login_cookies(new_user.email));
    await page.goto("/#recent");
    const time = page.getByRole("button", {name: "Zeitpunkt"});
    await expect(time).toBeVisible();
    const time_box = (await time.boundingBox())!;
    const unread_box = (await page.locator(".recent-unread-sort-button").boundingBox())!;
    expect(unread_box.x + unread_box.width).toBeLessThanOrEqual(time_box.x);
});

test("a long topic keeps its beginning in Arabic", async ({page, new_user}) => {
    await set_language(new_user, "ar");
    const topic = unique_topic("long").padEnd(60, "M");
    const stream_id = await create_channel(new_user, unique_name("arabic"));
    await create_channel_draft(new_user, {stream_id, topic}, "To a long topic");
    await page.context().addCookies(await dev_login_cookies(new_user.email));
    await page.goto("/#drafts");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    const label = page.locator(".draft-card .recipient-header-topic");
    await expect(label).toHaveText(topic);
    // Its direction is the text's own, so that the ellipsis comes last.
    await expect(label).toHaveCSS("direction", "ltr");
    await archive_channel(new_user, stream_id);
});

test("Back on Android leaves an overlay for good", async ({page, me}) => {
    const channel_id = await get_channel_id(me, CHANNEL);
    await page.goto("/#recent");
    await page.evaluate(() => {
        window.location.hash = "#feed";
    });
    await expect(page.locator(".message-feed")).toBeVisible();
    await page.evaluate(() => {
        window.location.hash = "#channels/subscribed";
    });
    const overlay = page.locator(".channels-overlay");
    await overlay.locator(`[data-stream-id="${channel_id}"] a`).first().tap();
    await expect(page).toHaveURL(new RegExp(`#channels/${channel_id}/`));

    await press_android_back(page);
    await expect(page).toHaveURL(/#channels\/subscribed$/);
    await expect(overlay).toBeVisible();
    await press_android_back(page);
    await expect(page).toHaveURL(/#feed$/);
    await expect(overlay).toBeHidden();
    await press_android_back(page);
    await expect(page).toHaveURL(/#recent$/);
});
