// Requests of the personal settings lists: alert words. See
// https://zulip.com/api/add-alert-words.

import * as z from "zod/mini";

import type {Account} from "../../api/client.ts";
import {api_request} from "../../api/client.ts";

export async function add_alert_words(account: Account, words: string[]): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: "/users/me/alert_words",
        params: {alert_words: words},
        schema: z.object({}),
    });
}

export async function remove_alert_words(account: Account, words: string[]): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: "/users/me/alert_words",
        params: {alert_words: words},
        schema: z.object({}),
    });
}
