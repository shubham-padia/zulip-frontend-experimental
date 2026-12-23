import {expect, test} from "./fixtures.ts";

test.use({user_email: "ZOE@zulip.com", allows_page_errors: true});

test("scripts in HTML that reaches the page by mistake do not run", async ({page, context}) => {
    await page.goto("/");
    await expect(page.getByRole("navigation", {name: "Channels and topics"})).toBeVisible();

    const blocked = await page.evaluate(async () => {
        const {promise, resolve} = Promise.withResolvers<string>();
        document.addEventListener("securitypolicyviolation", (event) => {
            resolve(event.effectiveDirective);
        });
        const image = document.createElement("div");
        image.innerHTML = `<img src="data:," onerror="localStorage.setItem('ran', 'image')">`;
        document.body.append(image);
        return promise;
    });
    expect(blocked).toBe("script-src-attr");

    // A blob: URL belongs to the app's origin.
    const new_page = context.waitForEvent("page");
    await page.evaluate(() => {
        const html = `<p>Opened</p><script>localStorage.setItem("ran", "blob")</script>`;
        window.open(URL.createObjectURL(new Blob([html], {type: "text/html"})));
    });
    await expect((await new_page).getByText("Opened")).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("ran"))).toBeNull();
});
