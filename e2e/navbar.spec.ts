import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {send_channel_message, set_presence_enabled} from "./zulip_api.ts";

test.use({user_email: "polonius@zulip.com", viewport: {width: 1440, height: 900}});

test("the sidebar buttons hide and show the sidebars, across a reload", async ({page}) => {
    await page.goto("/#feed");
    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    // A hidden sidebar leaves only signs.
    const filter = sidebar.getByLabel("Filter left sidebar");
    const user_list = page.getByRole("complementary", {name: "Users"});
    const navbar = page.getByRole("banner");
    const left_toggle = navbar.getByRole("button", {name: "Channels and topics"});
    const right_toggle = navbar.getByRole("button", {name: "Users"});
    await expect(filter).toBeVisible();
    await expect(user_list).toBeVisible();

    await left_toggle.click();
    await right_toggle.click();
    await expect(filter).toBeHidden();
    await expect(user_list).toBeHidden();
    await expect(left_toggle).toHaveAttribute("aria-expanded", "false");

    await page.reload();
    await expect(page.locator(".message-sheet")).toBeVisible();
    await expect(filter).toBeHidden();
    await left_toggle.click();
    await right_toggle.click();
    await expect(filter).toBeVisible();
    await expect(user_list).toBeVisible();
});

test("the navbar menus work from the keyboard", async ({page, me}) => {
    // The setting lives on the server, so a run that stopped while
    // invisible would leave the next run starting invisible.
    await set_presence_enabled(me, true);
    await page.goto("/#feed");
    const navbar = page.getByRole("banner");
    const gear = navbar.getByRole("button", {name: "Main menu"});
    await gear.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu", {name: "Main menu"});
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem", {name: "Channel settings"})).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitem", {name: "Organization settings"})).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(gear).toBeFocused();

    // Going invisible, and back, as Zulip's personal menu does.
    const personal = navbar.getByRole("button", {name: "Personal menu"});
    await personal.click();
    await page.getByRole("menuitem", {name: "Go invisible"}).click();
    await expect(personal.locator(".presence-dot-offline")).toBeAttached();
    await personal.click();
    await page.getByRole("menuitem", {name: "Turn off invisible mode"}).click();
    await expect(personal.locator(".presence-dot-active")).toBeAttached();
});

test.describe("at 800px wide", () => {
    test.use({viewport: {width: 800, height: 700}});

    test("the navbar fits the window", async ({page}) => {
        await page.goto("/#feed");
        await expect(page.locator(".message-sheet")).toBeVisible();
        const navbar = page.getByRole("banner");
        await expect(navbar.getByRole("button", {name: "Users"})).toBeInViewport({ratio: 1});
        expect(
            await page.evaluate(
                () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
            ),
        ).toBe(false);
    });
});

test("the channel's icon opens its menu in a topic", async ({page, me}) => {
    const topic = unique_topic("channel menu");
    await send_channel_message(me, {channel: CHANNEL, topic}, "Here.");
    await open_topic(page, me, topic);
    const title = page.locator(".sheet-title");
    await title.getByRole("button", {name: "Channel actions"}).click();
    const menu = page.getByRole("menu", {name: CHANNEL});
    await expect(menu.getByRole("menuitem", {name: "Channel settings"})).toBeVisible();
    await page.keyboard.press("Escape");
    // The name beside it leads to the channel.
    await title.getByRole("link", {name: CHANNEL, exact: true}).click();
    await expect(page).toHaveURL(/#narrow\/channel\/[^/]+$/);
});

test("the channel's name opens its menu", async ({page, me}) => {
    await open_topic(page, me, "channel menu");
    const button = page.locator(".sheet-title").getByRole("button", {name: CHANNEL, exact: true});
    await button.press("Enter");
    const menu = page.getByRole("menu", {name: CHANNEL});
    await expect(menu.getByText(/^\d+ subscribers?$/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(button).toBeFocused();

    await button.click();
    await menu.getByRole("menuitem", {name: "Go to list of topics"}).click();
    await expect(page).toHaveURL(/#topics\/channel\//);

    // The list's title is the channel's too.
    await button.click();
    await menu.getByRole("menuitem", {name: "Go to channel feed"}).click();
    await expect(page).toHaveURL(/#narrow\/channel\/[^/]+$/);
});

test.describe("at 720px wide", () => {
    test.use({viewport: {width: 720, height: 700}});

    test("the search field gives way to its button", async ({page}) => {
        await page.goto("/#feed");
        await expect(page.getByRole("button", {name: "Search", exact: true})).toBeVisible();
    });
});

test.describe("on a phone", () => {
    test.use({viewport: {width: 375, height: 760}});

    test("a long title keeps to the bar, over its channel", async ({page, me}) => {
        await open_topic(page, me, "a topic name long enough to fill a phone's title row");
        const bar = page.getByRole("banner");
        const topic = bar.locator(".phone-bar-name");
        const channel = bar.locator(".phone-bar-channel");
        await expect(channel).toHaveText(CHANNEL);
        const [bar_box, topic_box, channel_box] = await Promise.all(
            [bar, topic, channel].map(async (part) => part.boundingBox()),
        );
        expect(bar_box?.height).toBe(56);
        expect(topic_box?.width).toBeGreaterThan(200);
        expect(channel_box?.y).toBeGreaterThanOrEqual(
            (topic_box?.y ?? 0) + (topic_box?.height ?? 0) - 1,
        );
        const more = await bar.getByRole("button", {name: "Actions"}).boundingBox();
        expect((more?.x ?? 0) + (more?.width ?? 0)).toBeLessThanOrEqual(375);
    });
});
