import {CHANNEL, expect, open_topic, test} from "./fixtures.ts";
import {set_presence_enabled} from "./zulip_api.ts";

test.use({user_email: "polonius@zulip.com", viewport: {width: 1440, height: 900}});

test("the sidebar buttons hide and show the sidebars, across a reload", async ({page}) => {
    await page.goto("/#feed");
    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    const user_list = page.getByRole("complementary", {name: "Users"});
    const navbar = page.getByRole("banner");
    const left_toggle = navbar.getByRole("button", {name: "Channels and topics"});
    const right_toggle = navbar.getByRole("button", {name: "Users"});
    await expect(sidebar).toBeVisible();
    await expect(user_list).toBeVisible();

    await left_toggle.click();
    await right_toggle.click();
    await expect(sidebar).toBeHidden();
    await expect(user_list).toBeHidden();
    await expect(left_toggle).toHaveAttribute("aria-expanded", "false");

    await page.reload();
    await expect(page.locator(".message-sheet")).toBeVisible();
    await expect(sidebar).toBeHidden();
    await left_toggle.click();
    await right_toggle.click();
    await expect(sidebar).toBeVisible();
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
    await expect(personal.locator(".personal-avatar-circle-offline")).toBeAttached();
    await personal.click();
    await page.getByRole("menuitem", {name: "Turn off invisible mode"}).click();
    await expect(personal.locator(".personal-avatar-circle-active")).toBeAttached();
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

test("the channel's name opens its menu", async ({page, me}) => {
    await open_topic(page, me, "channel menu");
    const navbar = page.getByRole("banner");
    const button = navbar.getByRole("button", {name: CHANNEL, exact: true});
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

test.describe("at 768px wide", () => {
    test.use({viewport: {width: 768, height: 700}});

    test("a topic's title takes two lines, with room for the topic", async ({page, me}) => {
        await open_topic(page, me, "a topic name long enough to need room");
        const title = page.getByRole("banner").getByRole("heading", {level: 1});
        const channel = title.locator(".narrow-title-channel-name");
        const topic = title.locator(".narrow-title-topic");
        await expect(topic).toBeVisible();
        // The search field gives way to its button.
        await expect(page.getByRole("button", {name: "Search", exact: true})).toBeVisible();
        // The title shows the topic once it is known to have no
        // messages, whose headers would name it.
        await expect(async () => {
            const [channel_box, topic_box] = await Promise.all(
                [channel, topic].map(async (part) =>
                    part.evaluate((element) => {
                        const {top, bottom, width} = element.getBoundingClientRect();
                        return {top, bottom, width};
                    }),
                ),
            );
            expect(channel_box?.bottom).toBeLessThanOrEqual(topic_box?.top ?? 0);
            expect(topic_box?.width).toBeGreaterThan(200);
        }).toPass({timeout: 10_000});
    });
});

test.describe("on a phone", () => {
    test.use({viewport: {width: 375, height: 760}});

    test("a long title ends in an ellipsis, keeping the topic over the channel", async ({
        page,
        me,
    }) => {
        await page.goto("/#recent");
        const title = page.getByRole("banner").getByRole("heading", {level: 1});
        await expect(title).toHaveText("Recent conversations");
        // It fits on a common phone, and not on the smallest.
        expect(await title.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(
            false,
        );
        await page.setViewportSize({width: 320, height: 640});
        const recent = await title.evaluate((element) => ({
            clipped: element.scrollWidth > element.clientWidth,
            text_overflow: getComputedStyle(element).textOverflow,
            display: getComputedStyle(element).display,
        }));
        // Text in a flex container gets no ellipsis.
        expect(recent).toEqual({clipped: true, text_overflow: "ellipsis", display: "block"});
        await page.setViewportSize({width: 375, height: 760});

        await open_topic(page, me, "a topic name long enough to fill a phone's navbar");
        const channel = title.locator(".narrow-title-channel-name");
        const topic = title.locator(".narrow-title-topic");
        await expect(topic).toBeVisible();
        // The title shows the topic once it is known to have no
        // messages, whose headers would name it.
        await expect(async () => {
            const widths = await Promise.all(
                [channel, topic].map(async (part) =>
                    part.evaluate((element) => element.getBoundingClientRect().width),
                ),
            );
            // The back button leaves the title little room on a phone.
            expect(widths[1]).toBeGreaterThan(1.5 * (widths[0] ?? 0));
        }).toPass({timeout: 10_000});
    });
});
