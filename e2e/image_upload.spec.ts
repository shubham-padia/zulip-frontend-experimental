import {expect, test} from "./fixtures.ts";

test.use({user_email: "desdemona@zulip.com", viewport: {width: 1440, height: 900}});

test("crops the organization's icon before uploading it", async ({page}) => {
    await page.goto("/#organization/organization-profile");
    // A wide image, of which the icon takes a square.
    const buffer = Buffer.from(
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
