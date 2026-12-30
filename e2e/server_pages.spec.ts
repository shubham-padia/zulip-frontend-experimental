import type {Page} from "@playwright/test";

import {expect, test, unique_name} from "./fixtures.ts";
import {get_emailed_link} from "./zulip_api.ts";

// The Zulip server renders these pages itself, and this client gives
// them its own look.
async function expect_own_look(page: Page): Promise<void> {
    await expect(page.locator("body")).toHaveCSS("font-family", /Inter Variable/);
}

test("signing up by email", async ({page}) => {
    // Many pages, and an email in between.
    test.slow();
    const email = `${unique_name("new")}@zulip.com`;
    await page.goto("/register/");
    await expect_own_look(page);
    await page.getByRole("textbox", {name: "Email"}).fill(email);
    await page.getByRole("button", {name: "Sign up", exact: true}).click();
    await expect(page.getByText(email)).toBeVisible();
    await expect_own_look(page);

    let link: string | undefined;
    await expect(async () => {
        link = await get_emailed_link(email, "/accounts/do_confirm/");
        if (link === undefined) {
            // The development server's list loses an email when two
            // are sent at once.
            await page.getByRole("link", {name: "resend it"}).click();
        }
        expect(link).toBeDefined();
    }).toPass({intervals: [3000]});
    await page.goto(link!);
    // The page moves the focus there once it has loaded, also out of
    // another field that is being filled.
    const name_field = page.getByRole("textbox", {name: "Name"});
    await expect(name_field).toBeFocused();
    await name_field.fill("New Person");
    await expect_own_look(page);
    await page.getByRole("textbox", {name: "Password"}).fill("correct horse battery staple 7");
    // The bar shows how strong the password is.
    await expect(page.locator("#pw_strength .bar")).not.toHaveCSS(
        "background-color",
        "rgba(0, 0, 0, 0)",
    );
    // The error about the terms stands by their checkbox.
    await page.getByRole("button", {name: "Sign up"}).click();
    const error = (await page.locator(".terms-of-service p.alert-error").boundingBox())!;
    const terms = (await page.locator(".terms-of-service label").boundingBox())!;
    const newsletter = (await page.locator(".marketing-emails label").boundingBox())!;
    expect(error.y - (terms.y + terms.height)).toBeLessThan(
        newsletter.y - (error.y + error.height),
    );
    // The checkbox itself is hidden behind the one that is drawn.
    await page.getByText("I agree to the").click({position: {x: 5, y: 5}});
    await expect(page.locator("input[name='terms']")).toBeChecked();
    await page.getByRole("button", {name: "Sign up"}).click();

    // The server sends new users to its own address, which in
    // development is not this client's.
    await page.waitForURL((url) => url.pathname === "/");
    await page.goto("/");
    await expect(
        page.getByRole("banner").getByRole("button", {name: "Personal menu"}),
    ).toBeVisible();
});

test("an address that has an account leads to the login page", async ({page}) => {
    await page.setViewportSize({width: 320, height: 600});
    await page.goto("/register/");
    await page.getByRole("textbox", {name: "Email"}).fill("hamlet@zulip.com");
    await page.getByRole("button", {name: "Sign up", exact: true}).click();
    await expect(page.getByText("You've already registered")).toBeVisible();
    await expect(page.getByRole("textbox", {name: "Email"})).toHaveValue("hamlet@zulip.com");
    await expect_own_look(page);
    expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
});

test("finding accounts, and a link that is not valid", async ({page}) => {
    await page.goto("/accounts/find/");
    await expect_own_look(page);
    await page.getByRole("textbox", {name: "Email address"}).fill("hamlet@zulip.com");
    await page.getByRole("button", {name: "Find accounts"}).click();
    await expect(page.getByText("Emails sent!")).toBeVisible();
    await expect_own_look(page);

    await page.goto("/accounts/do_confirm/abc");
    await expect(page.getByRole("heading", {name: /confirmation link is malformed/})).toBeVisible();
    await expect_own_look(page);
});

test.describe("signed in", () => {
    test.use({user_email: "desdemona@zulip.com"});

    test("the settings menu leads to the usage statistics", async ({page, context}) => {
        await page.goto("/");
        await page.getByRole("banner").getByRole("button", {name: "Main menu"}).click();
        const link = page.getByRole("menuitem", {name: "Usage statistics"});
        const url = new URL((await link.getAttribute("href"))!);
        expect(url.pathname).toBe("/stats");

        const stats_page = await context.newPage();
        await stats_page.goto(url.pathname);
        await expect(
            stats_page.getByRole("heading", {name: "Zulip analytics for Zulip Dev"}),
        ).toBeVisible();
        await expect_own_look(stats_page);
    });

    test("the settings menu leads to the integrations", async ({page, context}) => {
        await page.goto("/");
        await page.getByRole("banner").getByRole("button", {name: "Main menu"}).click();
        const link = page.getByRole("menuitem", {name: "Integrations"});
        const url = new URL((await link.getAttribute("href"))!);
        expect(url.pathname).toBe("/integrations/");

        const catalog = await context.newPage();
        await catalog.goto(url.pathname);
        await expect(catalog.getByRole("heading", {name: /native integrations/})).toBeVisible();
        await expect_own_look(catalog);

        // Zulip's own scripts still work: the search and the page of
        // one integration.
        await catalog.getByPlaceholder("All integrations").fill("github");
        await expect(catalog.getByRole("link", {name: /Airbrake/})).toBeHidden();
        await catalog.locator('a[href="/integrations/github"]').click();
        await expect(
            catalog.getByRole("heading", {name: "Zulip GitHub integration"}),
        ).toBeVisible();
    });
});

test("a high contrast theme shows the edges and the focus of the server's pages", async ({
    page,
}) => {
    await page.emulateMedia({forcedColors: "active"});
    await page.goto("/integrations/");
    await expect(page.locator(".portico-landing .main")).toHaveCSS("outline-style", "solid");
    await page.goto("/accounts/find/");
    const email = page.getByRole("textbox", {name: "Email address"});
    await email.focus();
    await expect(email).toHaveCSS("outline-style", "solid");
});
