import {type Page, test as base, expect} from "@playwright/test";

import {
    type ZulipUser,
    archive_channel,
    create_channel,
    deactivate_user,
    dev_login,
    dev_login_cookies,
    get_channel_id,
    mark_onboarding_step_as_read,
    register_user,
    send_channel_message,
    stop_time_zone_offers,
} from "./zulip_api.ts";

// The channel the tests post in. Every user the tests use is
// subscribed to it in the development server's data.
export const CHANNEL = "Verona";

// Each test file logs in as its own user, so that files running in
// parallel do not see each other's settings changes or unread
// counts. Other users act through the API.
export const test = base.extend<{
    user_email: string | undefined;
    allows_page_errors: boolean;
    me: ZulipUser;
    othello: ZulipUser;
    small_channel: {name: string; channel_id: number};
    new_user: ZulipUser;
}>({
    // undefined starts the app logged out.
    user_email: [undefined, {option: true}],
    // For a test that breaks the page on purpose.
    allows_page_errors: [false, {option: true}],
    async me({user_email}, use) {
        if (user_email === undefined) {
            throw new Error("This test starts logged out.");
        }
        await use(await dev_login(user_email));
    },
    // Playwright reads a fixture's dependencies from its first
    // parameter, which must be a destructuring pattern.
    // eslint-disable-next-line no-empty-pattern
    async othello({}, use) {
        await use(await dev_login("othello@zulip.com"));
    },
    // Servers send no typing notifications in channels with over 100
    // subscribers, and everyone who signs up joins the shared one.
    async small_channel({me, othello}, use) {
        const name = unique_topic("small channel");
        const channel_id = await create_channel(me, name, [othello]);
        await use({name, channel_id});
        await archive_channel(me, channel_id);
    },
    // For what would disturb the tests that share a user. They get none
    // of what welcomes new users, and are deactivated afterwards, so
    // that channels don't fill up.
    // eslint-disable-next-line no-empty-pattern
    async new_user({}, use) {
        const user = await register_user();
        await stop_time_zone_offers(user);
        await mark_onboarding_step_as_read(user, "navigation_tour_video");
        await mark_onboarding_step_as_read(user, "intro_inbox_view_modal");
        await use(user);
        await deactivate_user(await dev_login("desdemona@zulip.com"), user.user_id);
    },
    // A route callback may still wait for the server as a test ends.
    async page({page, allows_page_errors}, use) {
        // An error that nothing catches can stop the whole app, even
        // where what the test looks at still works.
        const errors: string[] = [];
        page.on("pageerror", (error) => {
            errors.push(error.stack ?? error.message);
        });
        // The page's Content-Security-Policy stopped a part of the app.
        page.on("console", (message) => {
            if (message.text().includes("Content Security Policy")) {
                errors.push(message.text());
            }
        });
        await use(page);
        await page.unrouteAll({behavior: "ignoreErrors"});
        if (!allows_page_errors) {
            expect(errors, "uncaught errors in the page").toEqual([]);
        }
    },
    async storageState({user_email, baseURL}, use) {
        if (user_email === undefined) {
            await use(undefined);
            return;
        }
        const user = await dev_login(user_email);
        await stop_time_zone_offers(user);
        // Some of the development server's users have not accepted its
        // terms of service, which renewing the session would open.
        const last_visit = {
            name: `zulip_new_frontend.server_page.${user.user_id}`,
            value: JSON.stringify({visited_at: Date.now(), page_params: {}}),
        };
        await use({
            cookies: await dev_login_cookies(user_email),
            origins: [{origin: baseURL!, localStorage: [last_visit]}],
        });
    },
});

export {expect} from "@playwright/test";

// A name no earlier run has used, for what the tests create on shared
// data.
export function unique_name(prefix: string): string {
    return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// A topic no earlier run has used, so that tests start from an empty
// one.
export function unique_topic(name: string): string {
    return unique_name(`e2e ${name} `);
}

// Opens a topic by its URL.
export async function open_topic(
    page: Page,
    user: ZulipUser,
    topic: string,
    channel = CHANNEL,
): Promise<void> {
    const channel_id = await get_channel_id(user, channel);
    const slug = channel.replaceAll(" ", "-");
    await page.goto(`/#narrow/channel/${channel_id}-${slug}/topic/${encodeURIComponent(topic)}`);
}

// Opens a topic that a first message starts, and the compose box to it.
export async function open_new_topic(page: Page, user: ZulipUser, topic: string): Promise<void> {
    const content = "Start of the topic.";
    await send_channel_message(user, {channel: CHANNEL, topic}, content);
    await open_topic(page, user, topic);
    await expect(page.locator(".message-feed").getByText(content)).toBeVisible();
    await page.getByRole("button", {name: `Message #${CHANNEL} > ${topic}`}).click();
}
