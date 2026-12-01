// REST endpoints for the current user's settings. See
// https://zulip.com/api/update-settings.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";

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
    await api_request({
        account,
        method: "PATCH",
        path: "/settings",
        params: settings,
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}
