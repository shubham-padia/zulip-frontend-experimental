import type {Locator, Page, Route} from "@playwright/test";

import {expect, open_new_topic, test, unique_topic} from "./fixtures.ts";

test.use({user_email: "iago@zulip.com"});

type NewFile = {name: string; mimeType: string; buffer: Buffer};

function text_file(name: string, size = 10): NewFile {
    return {name, mimeType: "text/plain", buffer: Buffer.alloc(size, "a")};
}

const field_of = (page: Page): Locator => page.getByRole("textbox", {name: "Message"});
const chip = (page: Page, name: string): Locator =>
    page.locator(".compose-file-chip").filter({hasText: name});
const problems = (page: Page): Locator => page.locator(".message-problem");
const send = (page: Page): Locator => page.locator(".compose-send-button");

async function add_files(page: Page, files: NewFile[]): Promise<void> {
    await page.locator(".compose-file-input").setInputFiles(files);
}

// Smaller limits than a real server's, so that tests reach them quickly.
async function set_limits(page: Page): Promise<void> {
    await page.route("**/json/register", async (route) => {
        const response = await route.fetch();
        const body: unknown = await response.json();
        await route.fulfill({
            response,
            json: Object.assign({}, body, {max_message_length: 200, max_file_upload_size_mib: 1}),
        });
    });
}

// Holds back what is uploaded until the test lets it go on.
async function hold_uploads(page: Page): Promise<Route[]> {
    const held: Route[] = [];
    await page.route("**/api/v1/tus/**", async (route) => {
        if (route.request().method() === "PATCH") {
            held.push(route);
        } else {
            await route.continue();
        }
    });
    return held;
}

// The text around the chips, which each count as one letter.
async function text_with_chips(page: Page): Promise<string> {
    const text = await field_of(page).inputValue();
    return text.replaceAll(/\u{2060}\u{A0}+[^\u{A0}\n]+\u{A0}+\u{2060}/gu, "●");
}

test("a file is one letter of the text for the keyboard", async ({page, me}) => {
    await open_new_topic(page, me, unique_topic("chip keys"));
    const field = field_of(page);
    await field.fill("See");
    await add_files(page, [text_file("plan-of the harbor.txt")]);
    await expect(chip(page, "plan-of the harbor.txt").locator(".progress-ring")).toHaveCount(0);
    expect(await text_with_chips(page)).toBe("See\n●\n");

    // The cursor steps over the file.
    await field.press("Control+End");
    await field.press("ArrowLeft");
    await field.press("ArrowLeft");
    await field.pressSequentially("a");
    await field.press("ArrowRight");
    await field.pressSequentially("b");
    expect(await text_with_chips(page)).toBe("See\na●b\n");

    // Deleting takes all of it, and undo brings it back.
    await field.press("Backspace");
    await field.press("Backspace");
    expect(await text_with_chips(page)).toBe("See\na\n");
    await expect(page.locator(".compose-file-chip")).toHaveCount(0);
    await field.press("Control+z");
    expect(await text_with_chips(page)).toContain("●");
    await expect(chip(page, "plan-of the harbor.txt")).toBeVisible();

    // Deleting a word takes all of it, too.
    await field.press("Control+Backspace");
    await field.pressSequentially("c");
    expect(await text_with_chips(page)).not.toContain("●");
    expect(await field.inputValue()).not.toContain("harbor");
    // Undoing never shows a part of it.
    await field.press("Control+z");
    await field.press("Control+z");
    await expect.poll(async () => text_with_chips(page)).toBe("See\na●\n");

    // Shift with the arrow keys selects it, and gives it up again.
    const selected = async (): Promise<string> =>
        field.evaluate((element: HTMLTextAreaElement) => {
            const {value, selectionStart, selectionEnd} = element;
            return value.slice(selectionStart, selectionEnd);
        });
    await field.press("Control+End");
    await field.press("ArrowLeft");
    await field.press("Shift+ArrowLeft");
    await expect.poll(selected).toContain("harbor");
    await field.press("Shift+ArrowRight");
    await expect.poll(selected).toBe("");
});

test("a file stays whole while it is dragged, scrolled and undone", async ({page, me}) => {
    await open_new_topic(page, me, unique_topic("chip pointer"));
    const field = field_of(page);
    await add_files(page, [text_file("one.txt"), text_file("two.txt")]);
    await expect(page.locator(".compose-file-chip .progress-ring")).toHaveCount(0);
    await field.pressSequentially("and more");
    // Uploads that finish leave what the user did to undo.
    await field.press("Control+Backspace");
    await field.press("Control+z");
    expect(await text_with_chips(page)).toBe("●\n●\nand more");

    const box = (await chip(page, "one.txt").boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.dblclick(x, y);
    await expect(chip(page, "one.txt")).toHaveClass(/compose-file-chip-selected/);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 20, y + 40, {steps: 4});
    await page.mouse.move(x + 10, y + 56, {steps: 4});
    await page.mouse.up();
    expect(await text_with_chips(page)).toBe("●\n●\nand more");

    // The wheel over a chip's button scrolls the text with its chips.
    await field.press("Control+End");
    await page.keyboard.insertText("\n.".repeat(30));
    await field.press("Control+Home");
    await chip(page, "one.txt").getByRole("button").hover();
    await page.mouse.wheel(0, 120);
    const scroll_tops = async (): Promise<number[]> =>
        page.evaluate(() =>
            [".compose-textarea", ".message-layer"].map(
                (selector) => document.querySelector(selector)!.scrollTop,
            ),
        );
    await expect.poll(async () => (await scroll_tops())[0]).toBeGreaterThan(50);
    const [field_top, layer_top] = await scroll_tops();
    expect(layer_top).toBe(field_top);
});

test("a file can be moved by cutting and pasting it", async ({page, context, me}) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open_new_topic(page, me, unique_topic("chip paste"));
    const field = field_of(page);
    await add_files(page, [text_file("notes.txt")]);
    await expect(chip(page, "notes.txt").locator(".progress-ring")).toHaveCount(0);
    await field.press("Control+a");
    await field.press("Control+x");
    expect(await field.inputValue()).toBe("");
    expect(await page.evaluate(async () => navigator.clipboard.readText())).toMatch(
        /^\[notes\.txt\]\(\/user_uploads\/.+\)\n$/,
    );
    await field.pressSequentially("Here: ");
    await field.press("Control+v");
    expect(await text_with_chips(page)).toBe("Here: ●\n");
    await send(page).click();
    await expect(
        page.locator(".message-feed").getByRole("link", {name: "notes.txt"}),
    ).toBeVisible();
});

test("the chips are exactly where the field has their names", async ({page, context, me}) => {
    await open_new_topic(page, me, unique_topic("chip places"));
    const field = field_of(page);
    const names = [
        "a.txt",
        "a very long name of a file that nobody could want to read.pdf",
        "WWWWWWW MMMMMMMM WWWWWWW.mp4",
        "الخطة النهائية للميناء.pdf",
        "港口計劃的最後一個版本和所有的照片.pdf",
        "👩‍👩‍👧 family (1) [draft]–2/3.png",
    ];
    async function check_places(when: string): Promise<void> {
        const sizes = await page.evaluate(() => {
            const measure = (element: Element | null): number[] => [
                element?.clientWidth ?? 0,
                element?.scrollHeight ?? 0,
                element?.scrollTop ?? 0,
            ];
            return {
                field: measure(document.querySelector(".compose-textarea")),
                layer: measure(document.querySelector(".message-layer")),
                lines: Array.from(
                    document.querySelectorAll(".message-layer-file"),
                    (file) => file.getClientRects().length,
                ),
            };
        });
        expect(sizes.layer, when).toEqual(sizes.field);
        expect(sizes.lines, `each on one line, ${when}`).toEqual(names.map(() => 1));
    }
    const held = await hold_uploads(page);
    for (const width of [1100, 375, 320]) {
        await page.setViewportSize({width, height: 900});
        await field.fill("Several files, with a line in between that has to wrap: ");
        held.length = 0;
        await add_files(
            page,
            names.map((name) => text_file(name)),
        );
        await expect(page.locator(".compose-file-chip")).toHaveCount(names.length);
        await field.pressSequentially("and more text after them, which has to wrap, too.");
        await check_places(`uploading at ${width}px`);
        await expect.poll(() => held.length).toBe(names.length);
        await context.setOffline(true);
        await expect(chip(page, "a.txt").getByRole("progressbar")).toHaveCount(0);
        await check_places(`offline at ${width}px`);
        await context.setOffline(false);
        await expect(chip(page, "a.txt").getByRole("progressbar")).toBeVisible();
        for (const route of held) {
            await route.continue();
        }
        await expect(page.locator(".compose-file-chip .progress-ring")).toHaveCount(0);
        await check_places(`done at ${width}px`);
    }
});

test("Send and the problems stay on the screen in a low window", async ({page, me}) => {
    await set_limits(page);
    await open_new_topic(page, me, unique_topic("low window"));
    await page.getByRole("button", {name: "Not now"}).click();
    await add_files(page, [text_file("one.txt", 1_500_000), text_file("two.txt", 1_500_000)]);
    await field_of(page).pressSequentially("Some text");
    for (const [width, height] of [
        [1100, 400],
        [375, 400],
    ] as const) {
        await page.setViewportSize({width, height});
        await expect(send(page)).toBeInViewport({ratio: 1});
        const [text_end, list_start] = await page.evaluate(() => [
            document.querySelector(".compose-textarea")!.getBoundingClientRect().bottom,
            document.querySelector(".message-problems")!.getBoundingClientRect().top,
        ]);
        expect(text_end).toBeLessThanOrEqual(list_start);
    }
});

test("says what is wrong with files and puts it right", async ({page, me}) => {
    await set_limits(page);
    const held = await hold_uploads(page);
    await open_new_topic(page, me, unique_topic("file problems"));
    const field = field_of(page);
    await field.fill("The walk:");
    await add_files(page, [text_file("walk.txt"), text_file("plan.txt", 1_500_000)]);
    await expect(chip(page, "walk.txt").getByRole("progressbar")).toBeVisible();
    await expect(send(page)).toHaveText("Uploading, 0%");
    // The only problem needs no name.
    await expect(problems(page)).toHaveCount(1);
    await expect(problems(page).getByText("Too large: 1.5 MB, limit 1 MB")).toBeVisible();

    await expect.poll(() => held.length).toBe(1);
    await held[0]!.fulfill({status: 413, json: {message: "Over the quota."}});
    await expect(problems(page)).toHaveCount(2);
    await expect(problems(page).first()).toHaveText(
        /walk\.txt.?:Your organization has no storage left/,
    );
    await expect(send(page)).toHaveText("Send without 2 files");
    await chip(page, "walk.txt").locator(".compose-file-chip-name").click();
    await expect(problems(page).first()).toHaveClass(/message-problem-picked/);

    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", {name: "Choose another"}).click();
    await (await chooser).setFiles([text_file("small.txt")]);
    await expect.poll(() => held.length).toBe(2);
    await held[1]!.continue();
    await expect(chip(page, "small.txt").getByRole("progressbar")).toHaveCount(0);
    await expect(chip(page, "plan.txt")).toHaveCount(0);

    await expect(send(page)).toHaveText("Send without walk.txt");
    await send(page).click();
    const feed = page.locator(".message-feed");
    await expect(feed.getByRole("link", {name: "small.txt"})).toBeVisible();
    await expect(feed.getByText("walk.txt")).toHaveCount(0);
    await expect(field).toHaveValue("");
});

test("splits a message that is too long", async ({page, me}) => {
    await set_limits(page);
    await open_new_topic(page, me, unique_topic("too long"));
    const field = field_of(page);
    const first = "word ".repeat(38).trim();
    await field.fill(`${first} second message`);
    await expect(send(page)).toHaveText("Too long");
    await expect(problems(page).getByText("4 characters too many")).toBeVisible();
    await expect(page.locator(".message-layer-over")).toHaveText("sage");
    await page.getByRole("button", {name: "Split into 2 messages"}).click();
    await expect(field).toHaveValue(`${first} second`);
    await page.getByRole("button", {name: "Put it back"}).click();
    await expect(field).toHaveValue(`${first} second message`);
    await page.getByRole("button", {name: "Split into 2 messages"}).click();
    // Undoing it leaves nothing waiting.
    await field.press("Control+z");
    await expect(field).toHaveValue(`${first} second message`);
    await expect(problems(page)).toHaveCount(1);
    await page.getByRole("button", {name: "Split into 2 messages"}).click();
    await send(page).click();
    await expect(field).toHaveValue("message");
    await expect(field).toBeFocused();
    await expect(page.locator(".message-feed").getByText(`${first} second`)).toBeVisible();
});
