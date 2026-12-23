import {expect, test} from "./fixtures.ts";

test.use({user_email: "hamlet@zulip.com", viewport: {width: 1280, height: 900}});

const image = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"/>`;

test("the GIF picker loads more while there is room, and can be resized", async ({page}) => {
    await page.route("**/json/register", async (route) => {
        const response = await route.fetch();
        const data: unknown = await response.json();
        await route.fulfill({
            response,
            json: {...(data instanceof Object && data), tenor_api_key: "key"},
        });
    });
    let pages = 0;
    await page.route("https://tenor.googleapis.com/**", async (route) => {
        pages += 1;
        const names = Array.from({length: 15}, (_, index) => `${pages}-${index}`);
        await route.fulfill({
            headers: {"Access-Control-Allow-Origin": "*"},
            json: {
                results: names.map((name) => ({
                    media_formats: {
                        tinygif: {url: `https://media.tenor.com/${name}/tiny.gif`},
                        mediumgif: {url: `https://media.tenor.com/${name}/medium.gif`},
                    },
                })),
                next: String(pages),
            },
        });
    });
    await page.route("https://media.tenor.com/**", async (route) => {
        await route.fulfill({contentType: "image/svg+xml", body: image});
    });
    await page.goto("/#inbox");
    await page.getByRole("button", {name: "Start new conversation"}).click();
    await page.getByRole("button", {name: "Add to message"}).click();
    await page.getByRole("menuitem", {name: "Add GIF"}).click();
    const picker = page.getByRole("dialog", {name: "Add GIF"});
    const gifs = picker.locator(".gif-picker-gif");
    await expect.poll(async () => gifs.count()).toBeGreaterThan(15);
    const loaded = await gifs.count();
    await picker.locator(".gif-picker-scroll").hover();
    await page.mouse.wheel(0, 3000);
    await expect.poll(async () => gifs.count()).toBeGreaterThan(loaded);

    // The picker stays centered, so it grows on both sides.
    const before = (await picker.boundingBox())!;
    await page.mouse.move(before.x + before.width - 2, before.y + before.height / 2);
    await page.mouse.down();
    await page.mouse.move(before.x + before.width + 98, before.y + before.height / 2, {steps: 4});
    await page.mouse.up();
    const after = (await picker.boundingBox())!;
    expect(after.width).toBeCloseTo(before.width + 200, 0);
    expect(after.x).toBeCloseTo(before.x - 100, 0);
    expect(after.height).toBeCloseTo(before.height, 0);
});
