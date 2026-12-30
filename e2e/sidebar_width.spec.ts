import {expect, test} from "./fixtures.ts";

test.use({user_email: "hamlet@zulip.com", viewport: {width: 1280, height: 800}});

test("the sidebar's edge can be dragged, and stays there", async ({page}) => {
    await page.goto("/#recent");
    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    const edge = page.getByRole("separator", {name: "Resize left sidebar"});
    const width = async (): Promise<number> => (await sidebar.boundingBox())!.width;
    await expect(edge).toBeVisible();
    const default_width = await width();

    await page.mouse.move(default_width + 2, 400);
    await page.mouse.down();
    await page.mouse.move(default_width + 72, 420, {steps: 4});
    await page.mouse.up();
    expect(Math.round(await width())).toBe(Math.round(default_width) + 70);
    await page.reload();
    await expect(edge).toBeVisible();
    expect(Math.round(await width())).toBe(Math.round(default_width) + 70);

    await edge.dblclick();
    expect(await width()).toBe(default_width);
});
