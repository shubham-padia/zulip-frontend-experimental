import {type Page, test as base} from "@playwright/test";

import {ACCOUNT_STORAGE_KEY} from "../src/storage/account_storage.ts";

import {type ZulipUser, dev_login, get_channel_id} from "./zulip_api.ts";

// The channel the tests post in. Every user the tests use is
// subscribed to it in the development server's data.
export const CHANNEL = "Verona";

// Each test file logs in as its own user, so that files running in
// parallel do not see each other's settings changes or unread
// counts. Other users act through the API.
export const test = base.extend<{
    user_email: string | undefined;
    me: ZulipUser;
    othello: ZulipUser;
}>({
    // undefined starts the app logged out.
    user_email: [undefined, {option: true}],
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
    async storageState({user_email, baseURL}, use) {
        if (user_email === undefined || baseURL === undefined) {
            await use(undefined);
            return;
        }
        const {email, api_key} = await dev_login(user_email);
        await use({
            cookies: [],
            origins: [
                {
                    origin: baseURL,
                    localStorage: [
                        {name: ACCOUNT_STORAGE_KEY, value: JSON.stringify({email, api_key})},
                    ],
                },
            ],
        });
    },
});

export {expect} from "@playwright/test";

// A topic name no earlier run has used, so that tests start from an
// empty topic on shared data.
export function unique_topic(name: string): string {
    return `e2e ${name} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// Opens a topic of CHANNEL by its URL.
export async function open_topic(page: Page, user: ZulipUser, topic: string): Promise<void> {
    const channel_id = await get_channel_id(user, CHANNEL);
    await page.goto(`/#narrow/channel/${channel_id}-${CHANNEL}/topic/${encodeURIComponent(topic)}`);
}
