import {CHANNEL, expect, test} from "./fixtures.ts";

test.use({user_email: "hamlet@zulip.com", viewport: {width: 1280, height: 420}});

test("the open channel's paper is joined with the page at its side", async ({page}) => {
    await page.goto("/#recent");
    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    const scroller = sidebar.locator(".left-sidebar-scroll");
    const paper = sidebar.locator(".channel-item-open");
    const sheet = page.locator(".app-sheet");
    await sidebar.getByRole("link", {name: CHANNEL}).first().click();
    await expect(paper).toBeVisible();
    // Puts the paper's middle at a share of the list's height.
    const scroll_paper_to = async (share: number): Promise<void> => {
        await scroller.evaluate((element, target) => {
            const list = element.getBoundingClientRect();
            const rect = element.querySelector(".channel-item-open")!.getBoundingClientRect();
            element.scrollTop += rect.top + rect.height / 2 - (list.top + list.height * target);
        }, share);
    };

    await scroll_paper_to(1);
    await expect(sheet).toHaveCSS("border-bottom-left-radius", "0px");
    // The window grows past the end of the paper.
    await page.setViewportSize({width: 1280, height: 1400});
    await expect(sheet).not.toHaveCSS("border-bottom-left-radius", "0px");

    await page.setViewportSize({width: 1280, height: 420});
    await scroll_paper_to(1);
    await expect(sheet).toHaveCSS("border-bottom-left-radius", "0px");
    await page.getByRole("banner").getByRole("button", {name: "Channels and topics"}).click();
    await expect(sheet).not.toHaveCSS("border-bottom-left-radius", "0px");
});
