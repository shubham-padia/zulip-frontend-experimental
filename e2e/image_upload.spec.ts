import type {Page} from "@playwright/test";

import {expect, test} from "./fixtures.ts";

test.use({user_email: "desdemona@zulip.com", viewport: {width: 1440, height: 900}});

// A wide image, of which a square is cut out.
async function wide_image(page: Page): Promise<Buffer> {
    return Buffer.from(
        await page.evaluate(() => {
            const canvas = document.createElement("canvas");
            canvas.width = 600;
            canvas.height = 300;
            const context = canvas.getContext("2d")!;
            context.fillStyle = "teal";
            context.fillRect(0, 0, 600, 300);
            return canvas.toDataURL("image/png").slice("data:image/png;base64,".length);
        }),
        "base64",
    );
}

test("crops the organization's icon before uploading it", async ({page}) => {
    await page.goto("/#organization/organization-profile");
    const buffer = await wide_image(page);
    const widget = page.locator(".realm-icon-upload");
    await widget
        .locator("input[type=file]")
        .setInputFiles({name: "wide.png", mimeType: "image/png", buffer});
    const dialog = page.getByRole("dialog", {name: "Editing wide.png"});
    await dialog.getByRole("button", {name: "Zoom in"}).click();
    const request = page.waitForRequest((request) => request.url().includes("/realm/icon"));
    await dialog.getByRole("button", {name: "Save changes"}).click();
    await request;
    await expect(dialog).toBeHidden();

    const image = widget.locator("img");
    await expect(image).toHaveAttribute("src", /icon\.png/);
    await expect
        .poll(async () =>
            image.evaluate((element) =>
                element instanceof HTMLImageElement
                    ? [element.naturalWidth, element.naturalHeight]
                    : [],
            ),
        )
        .toEqual([100, 100]);

    await widget.hover();
    await widget.getByRole("button", {name: "Delete icon"}).click();
    await expect(widget.getByRole("button", {name: "Delete icon"})).toHaveCount(0);
});

test("shows a new profile picture where others see it, saves it and deletes it", async ({page}) => {
    await page.goto("/#settings/profile");
    const picture = page.locator(".profile-avatar .image-upload-frame img");
    await page.getByRole("button", {name: "Upload new profile picture"}).click();
    const dialog = page.getByRole("dialog", {name: "Your picture"});
    await dialog.locator("input[type=file]").setInputFiles({
        name: "wide.png",
        mimeType: "image/png",
        buffer: await wide_image(page),
    });
    await expect(dialog.locator(".picture-places .cropped-picture-image")).toHaveCount(3);
    const preview = dialog.locator(".cropped-picture-image").first();
    const whole = await preview.getAttribute("style");
    await dialog.getByRole("slider").press("ArrowRight");
    await expect(preview).not.toHaveAttribute("style", whole!);
    // Turning it shows all of its height again.
    await dialog.getByRole("button", {name: "Rotate"}).click();
    await expect(preview).toHaveAttribute("style", /rotate\(90deg\)/);
    await expect(dialog.getByRole("slider")).toHaveValue("0");
    await dialog.getByRole("button", {name: "Use this picture"}).click();
    await expect(dialog).toBeHidden();
    await expect(picture).toHaveAttribute("src", /user_avatars/);

    await page.getByRole("button", {name: "Upload new profile picture"}).click();
    await dialog.getByRole("button", {name: "Delete"}).click();
    await page
        .getByRole("dialog", {name: "Delete profile picture"})
        .getByRole("button", {name: "Confirm"})
        .click();
    await expect(dialog.getByRole("button", {name: "Delete"})).toHaveCount(0);
    await dialog.getByRole("button", {name: "Done"}).click();
    await expect(page.locator('.profile-avatar img[src*="user_avatars"]')).toHaveCount(0);
});

// A JPEG of which the camera says that it is to be turned.
async function turned_photo(page: Page): Promise<Buffer> {
    const photo = Buffer.from(
        await page.evaluate(() => {
            const canvas = document.createElement("canvas");
            canvas.width = 600;
            canvas.height = 300;
            canvas.getContext("2d")!.fillRect(0, 0, 300, 300);
            return canvas.toDataURL("image/jpeg").slice("data:image/jpeg;base64,".length);
        }),
        "base64",
    );
    // An Exif segment with an orientation of 6, a quarter turn.
    const exif = Buffer.from(
        "ffe1002245786966000049492a0008000000010012010300010000000600000000000000",
        "hex",
    );
    return Buffer.concat([photo.subarray(0, 2), exif, photo.subarray(2)]);
}

test("shows a photo that the camera has turned as it will be saved", async ({page}) => {
    await page.goto("/#settings/profile");
    await page.getByRole("button", {name: "Upload new profile picture"}).click();
    const dialog = page.getByRole("dialog", {name: "Your picture"});
    await dialog.locator("input[type=file]").setInputFiles({
        name: "turned.jpg",
        mimeType: "image/jpeg",
        buffer: await turned_photo(page),
    });
    const preview = dialog.locator(".cropped-picture-image").first();
    await expect(preview).toBeVisible();
    // It is upright already, twice as high as wide.
    const [width, height, transform] = await preview.evaluate((element) =>
        element instanceof HTMLImageElement
            ? [element.naturalWidth, element.naturalHeight, element.style.transform]
            : [],
    );
    expect([width, height]).toEqual([300, 600]);
    expect(transform).not.toContain("rotate(90deg)");
});
