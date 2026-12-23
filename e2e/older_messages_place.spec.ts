import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {mark_all_as_read, send_channel_message} from "./zulip_api.ts";

test.use({user_email: "desdemona@zulip.com", viewport: {width: 1280, height: 700}});

test("scrolling up as older messages arrive is not undone", async ({page, me, othello}) => {
    test.setTimeout(90_000);
    const topic = unique_topic("older messages");
    await Array.fromAsync(Array.from({length: 45}).keys(), async (index) =>
        send_channel_message(
            index % 5 === 0 ? me : othello,
            {channel: CHANNEL, topic},
            `Message ${index}.\n\nIts second line.`,
        ),
    );
    await mark_all_as_read(me);
    // The feed starts with the newest messages only, and the older
    // ones wait until they are let through.
    const older_messages = Promise.withResolvers<undefined>();
    await page.route(
        (url) => url.pathname.endsWith("/messages") && url.searchParams.get("num_after") === "0",
        async (route) => {
            const url = new URL(route.request().url());
            if (url.searchParams.get("narrow")?.includes("topic") !== true) {
                // The app's preloaded history has them too.
                await route.abort();
                return;
            }
            if (url.searchParams.get("anchor") === "newest") {
                url.searchParams.set("num_before", "20");
            } else {
                await older_messages.promise;
            }
            await route.continue({url: url.href});
        },
    );
    await open_topic(page, me, topic);
    const list = page.locator(".message-feed-list");
    await expect(list.getByText("Message 44.")).toBeInViewport();
    await list.hover();
    const height = await list.evaluate((element) => element.scrollHeight);
    older_messages.resolve(undefined);
    await page.waitForFunction(
        (old_height) =>
            document.querySelector(".message-feed-list")!.scrollHeight > old_height + 300,
        height,
    );
    await page.mouse.wheel(0, -900);
    await expect(list.getByText("Message 44.")).not.toBeInViewport();
    // The list measures the messages it draws there, and must not go
    // back to its end after that.
    await page.waitForTimeout(500);
    await expect(list.getByText("Message 44.")).not.toBeInViewport();
});
