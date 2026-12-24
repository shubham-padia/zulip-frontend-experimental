// Typing notifications. See https://zulip.com/api/set-typing-status.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";

export type TypingRecipient =
    {type: "direct"; user_ids: number[]} | {type: "stream"; stream_id: number; topic: string};

export async function set_typing_status(
    account: Account,
    to: TypingRecipient,
    op: "start" | "stop",
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: "/typing",
        params:
            to.type === "direct"
                ? {type: "direct", op, to: to.user_ids}
                : {type: "stream", op, stream_id: to.stream_id, topic: to.topic},
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}

// Tells whoever would be notified of the edit that the user started
// or stopped editing a message. See
// https://zulip.com/api/set-typing-status-for-message-edit.
export async function set_message_edit_typing_status(
    account: Account,
    {message_id, op}: {message_id: number; op: "start" | "stop"},
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: `/messages/${message_id}/typing`,
        params: {op},
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}
