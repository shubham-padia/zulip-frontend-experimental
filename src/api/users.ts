// Requests about other users.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";

// Mutes or unmutes a user for the current user. See
// https://zulip.com/api/mute-user and
// https://zulip.com/api/unmute-user.
export async function update_muted_user(
    account: Account,
    user_id: number,
    muted: boolean,
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: muted ? "POST" : "DELETE",
        path: `/users/me/muted_users/${user_id}`,
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}
