import type {Page} from "@playwright/test";
import * as z from "zod/mini";

import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {add_reaction, send_channel_message} from "./zulip_api.ts";

test.use({user_email: "desdemona@zulip.com"});

// The relative luminance of an element's computed color property,
// from 0 for black to 1 for white.
async function luminance(
    page: Page,
    selector: string,
    property: "color" | "backgroundColor",
): Promise<number> {
    const color = await page
        .locator(selector)
        .first()
        .evaluate((element, name) => getComputedStyle(element)[name], property);
    const channels = /^rgba?\((\d+), (\d+), (\d+)/.exec(color);
    if (channels === null) {
        throw new Error(`Unexpected color ${color}.`);
    }
    const [red, green, blue] = channels.slice(1, 4).map((channel) => {
        const value = Number(channel) / 255;
        return value <= 0.039_28 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
}

test("the dark theme follows the system color scheme", async ({page}) => {
    await page.emulateMedia({colorScheme: "light"});
    await page.goto("/#feed");
    await expect(page.locator(".message-feed .message-row").first()).toBeVisible();
    expect(await luminance(page, "body", "backgroundColor")).toBeGreaterThan(0.7);
    expect(await luminance(page, ".app-sheet", "backgroundColor")).toBeGreaterThan(0.7);
    expect(await luminance(page, ".message-row", "color")).toBeLessThan(0.1);

    await page.emulateMedia({colorScheme: "dark"});
    expect(await luminance(page, "body", "backgroundColor")).toBeLessThan(0.05);
    expect(await luminance(page, ".app-sheet", "backgroundColor")).toBeLessThan(0.05);
    expect(await luminance(page, ".message-row", "color")).toBeGreaterThan(0.5);
});

test.describe("at 480px wide", () => {
    test.use({viewport: {width: 480, height: 800}});

    test("nothing overflows, and the sidebar opens and closes", async ({page}) => {
        await page.goto("/#feed");
        await expect(page.locator(".message-feed .message-row").first()).toBeVisible();
        const has_horizontal_overflow = async (): Promise<boolean> =>
            page.evaluate(
                () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
            );
        expect(await has_horizontal_overflow()).toBe(false);

        await page.goto("/#inbox");
        const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
        const toggle = page.getByRole("button", {name: "Channels and topics"});
        await expect(sidebar).toBeHidden();
        await expect(toggle).toHaveAttribute("aria-expanded", "false");

        await toggle.click();
        await expect(toggle).toHaveAttribute("aria-expanded", "true");
        await expect(sidebar).toBeInViewport({ratio: 1});
        expect(await has_horizontal_overflow()).toBe(false);

        // Going to a channel closes it, and going back opens it again.
        await sidebar.locator(".channel-row").first().click();
        await expect(page).toHaveURL(/#narrow\/channel\//);
        await expect(sidebar).toBeHidden();
        expect(await has_horizontal_overflow()).toBe(false);
        await page.goBack();
        await expect(sidebar).toBeVisible();

        // Escape closes it too.
        await page.keyboard.press("Escape");
        await expect(sidebar).toBeHidden();
        await expect(toggle).toHaveAttribute("aria-expanded", "false");
        await expect(toggle).toBeFocused();
    });
});

test.describe("with reduced motion", () => {
    test.use({contextOptions: {reducedMotion: "reduce"}});

    test("nothing animates", async ({page, me, othello}) => {
        const topic = unique_topic("motion");
        const other_topic = unique_topic("motion");
        const message_id = await send_channel_message(
            othello,
            {channel: CHANNEL, topic},
            "A message to react to.",
        );
        await open_topic(page, me, topic);
        const row = page.locator(`.message-feed .message-row[data-message-id="${message_id}"]`);
        await expect(row).toBeVisible();

        // A new reaction pops, and a changed unread count scales up.
        await add_reaction(othello, message_id, "octopus");
        await send_channel_message(othello, {channel: CHANNEL, topic: other_topic}, "Unread.");
        await expect(row.locator(".message-reaction")).toHaveClass(/message-reaction-new/);
        await expect(
            page.locator(".topic-row", {hasText: other_topic}).locator(".unread-count"),
        ).toHaveText("1");

        // Animations that last no time at all end before they show.
        const animations = await page.evaluate(() =>
            document
                .getAnimations()
                .filter((animation) => {
                    const duration = animation.effect?.getComputedTiming().activeDuration;
                    return typeof duration === "number" && duration > 0;
                })
                .map((animation) => {
                    const target =
                        animation.effect instanceof KeyframeEffect ? animation.effect.target : null;
                    return `${animation.constructor.name} on ${target?.className ?? "?"}`;
                }),
        );
        expect(animations).toEqual([]);
    });
});

async function use_font_size(page: Page, font_size_px: number): Promise<void> {
    await page.route("**/json/register", async (route) => {
        const response = await route.fetch();
        const register = z
            .looseObject({user_settings: z.looseObject({})})
            .parse(await response.json());
        register.user_settings["web_font_size_px"] = font_size_px;
        await route.fulfill({response, json: register});
    });
}

for (const [setting_px, time_px] of [
    [12, 9.53333],
    [20, 16.4667],
] as const) {
    test(`times keep their share of the text's size at ${setting_px}px`, async ({page}) => {
        await use_font_size(page, setting_px);
        await page.goto("/#feed");
        await expect(page.locator(".message-feed .message-row > .message-time").first()).toHaveCSS(
            "font-size",
            `${time_px}px`,
        );
    });
}

test("the user list leaves its room to the messages where large text needs it", async ({page}) => {
    await use_font_size(page, 20);
    await page.setViewportSize({width: 1400, height: 900});
    await page.goto("/#feed");
    await expect(page.locator(".message-feed .message-row").first()).toBeVisible();
    await expect(page.getByRole("complementary", {name: "Users"})).toBeHidden();
    const right_edge = async (selector: string): Promise<number> =>
        page.locator(selector).evaluate((element) => element.getBoundingClientRect().right);
    expect(await right_edge(".app-main-column")).toBe(await right_edge(".app-sheet"));
});

test("prints black on white in the dark theme", async ({page, me}) => {
    const topic = unique_topic("print");
    await send_channel_message(me, {channel: CHANNEL, topic}, "For paper.");
    await page.emulateMedia({colorScheme: "dark"});
    await open_topic(page, me, topic);
    await expect(page.locator(".message-feed").getByText("For paper.")).toBeVisible();
    await page.emulateMedia({colorScheme: "dark", media: "print"});
    expect(await luminance(page, ".message-row", "color")).toBeLessThan(0.1);
    for (const selector of ["body", ".app-layout", ".app-sheet", ".message-row-selected"]) {
        const element = page.locator(selector).first();
        await expect(element).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
        await expect(element).toHaveCSS("background-image", "none");
    }
    await expect(page.locator(".search-box")).toBeHidden();
});
