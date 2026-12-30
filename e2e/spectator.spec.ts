import {CHANNEL, expect, test, unique_topic} from "./fixtures.ts";
import {dev_login, get_channel_id, send_channel_message} from "./zulip_api.ts";

// The development server's data has this one web-public channel.
const PUBLIC_CHANNEL = "Rome";

test("anyone can read public channels, and is asked to log in to do more", async ({page}) => {
    // Subscribed to both channels.
    const zoe = await dev_login("ZOE@zulip.com");
    const topic = unique_topic("spectator");
    await send_channel_message(zoe, {channel: PUBLIC_CHANNEL, topic}, "Friends, Romans");
    const public_id = await get_channel_id(zoe, PUBLIC_CHANNEL);
    const other_id = await get_channel_id(zoe, CHANNEL);
    const topic_hash = `#narrow/channel/${public_id}-${PUBLIC_CHANNEL}/topic/${encodeURIComponent(topic)}`;

    await page.goto(`/${topic_hash}`);
    const message = page.getByRole("main").getByText("Friends, Romans");
    await expect(message).toBeVisible();
    const sidebar = page.getByRole("navigation", {name: "Channels and topics"});
    await expect(sidebar.getByRole("link", {name: PUBLIC_CHANNEL})).toBeVisible();
    await expect(sidebar.getByRole("link", {name: CHANNEL})).toHaveCount(0);

    // Replying takes an account.
    const dialog = page.getByRole("dialog", {name: "Join Zulip Dev"});
    await page.keyboard.press("r");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", {name: "Close"}).click();
    await expect(dialog).toBeHidden();

    // A channel that is not public opens once they log in.
    await page.evaluate((hash) => {
        window.location.hash = hash;
    }, `#narrow/channel/${other_id}-${CHANNEL}`);
    await expect(dialog).toContainText("This is not a publicly accessible conversation.");
    await dialog.getByRole("button", {name: "Close"}).click();
    await expect(page.getByRole("main")).toContainText(
        "This is not a publicly accessible conversation.",
    );
    await page.getByRole("banner").getByRole("button", {name: "Log in"}).click();
    await page.getByRole("button", {name: "prospero@zulip.com"}).click();
    await expect(
        page.getByRole("banner").getByRole("button", {name: "Personal menu"}),
    ).toBeVisible();
    expect(new URL(page.url()).hash).toBe(`#narrow/channel/${other_id}-${CHANNEL}`);
});

test("a spectator's theme and text size are kept, and the login page leads back", async ({
    page,
}) => {
    await page.goto("/");
    const banner = page.getByRole("banner");
    await banner.getByRole("button", {name: "Main menu"}).click();
    await page.getByRole("menuitemradio", {name: "Dark theme"}).click();
    await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
    // The menu stays open for another choice.
    const relaxed = page.getByRole("menuitemradio", {name: "Relaxed"});
    await relaxed.click();
    await expect(relaxed).toHaveAttribute("aria-checked", "true");
    await expect(page.locator("html")).toHaveCSS("--base-font-size-px", "17px");
    await page.reload();
    await expect(banner.getByRole("button", {name: "Log in"})).toBeVisible();
    await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
    await expect(page.locator("html")).toHaveCSS("--base-font-size-px", "17px");
    await banner.getByRole("button", {name: "Main menu"}).click();
    await expect(relaxed).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Escape");

    await banner.getByRole("button", {name: "Log in"}).click();
    await page.getByRole("button", {name: "View without an account"}).click();
    await expect(page.getByRole("navigation", {name: "Channels and topics"})).toBeVisible();
});

test("the help on message formatting asks nobody to log in", async ({page}) => {
    await page.goto("/#message-formatting");
    const help = page.getByRole("dialog");
    // The last example that needs more than the Markdown code.
    await expect(help.locator(".katex-display")).toBeVisible();
    await expect(help).toHaveCount(1);
});
