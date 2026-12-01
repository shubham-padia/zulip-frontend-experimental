// Requests of the personal settings lists: alert words, muted users
// and topics' visibility policies. See
// https://zulip.com/api/add-alert-words, /api/mute-user and
// /api/update-user-topic.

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

export async function unmute_user(account: Account, user_id: number): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: `/users/me/muted_users/${user_id}`,
        schema: z.object({}),
    });
}

// visibility_policy: 0 none, 1 muted, 2 unmuted or 3 followed.
export async function update_user_topic(
    account: Account,
    topic: {stream_id: number; topic: string; visibility_policy: number},
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: "/user_topics",
        params: topic,
        schema: z.object({}),
    });
}
