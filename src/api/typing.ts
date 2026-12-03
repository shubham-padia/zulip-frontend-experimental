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

// Feature level 351 added message edit typing notifications, as
// POST /message_edit_typing; level 361 moved them to
// POST /messages/{message_id}/typing.
export const message_edit_typing_feature_level = 351;
const message_edit_typing_path_feature_level = 361;

// Tells whoever would be notified of the edit that the user started
// or stopped editing a message. See
// https://zulip.com/api/set-typing-status-for-message-edit.
export async function set_message_edit_typing_status(
    account: Account,
    options: {message_id: number; op: "start" | "stop"; feature_level: number},
    signal?: AbortSignal,
): Promise<void> {
    const {message_id, op, feature_level} = options;
    await api_request({
        account,
        method: "POST",
        ...(feature_level >= message_edit_typing_path_feature_level
            ? {path: `/messages/${message_id}/typing`, params: {op}}
            : {path: "/message_edit_typing", params: {op, message_id}}),
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}
