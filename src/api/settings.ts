// REST endpoints for the current user's settings. See
// https://zulip.com/api/update-settings.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";

// Settles once the settings changed so far are saved or refused.
const last_requests = new WeakMap<Account, Promise<unknown>>();

// The user can change a setting again before it is saved. The requests
// go out one after another, as the server would otherwise keep
// whichever it handles last.
export async function send_settings_in_order(
    account: Account,
    send: () => Promise<void>,
): Promise<void> {
    const previous = last_requests.get(account);
    const request = (async () => {
        await Promise.allSettled([previous]);
        await send();
    })();
    last_requests.set(account, request);
    await request;
}

export async function update_settings(
    account: Account,
    settings: {
        enter_sends?: boolean;
        presence_enabled?: boolean;
        user_list_style?: number;
        starred_message_counts?: boolean;
        web_left_sidebar_unreads_count_summary?: boolean;
        web_home_view?: string;
        web_left_sidebar_show_channel_folders?: boolean;
        web_stream_unreads_count_display_policy?: number;
        web_channel_default_view?: number;
    },
    signal?: AbortSignal,
): Promise<void> {
    await send_settings_in_order(account, async () => {
        signal?.throwIfAborted();
        await api_request({
            account,
            method: "PATCH",
            path: "/settings",
            params: settings,
            schema: z.object({}),
            ...(signal !== undefined && {signal}),
        });
    });
}
