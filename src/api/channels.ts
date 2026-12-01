// Requests about channels.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";

const subscribers_response_schema = z.object({subscribers: z.array(z.number())});

// The ids of every user subscribed to a channel. See
// https://zulip.com/api/get-subscribers.
export async function get_channel_subscribers(
    account: Account,
    channel_id: number,
    signal?: AbortSignal,
): Promise<number[]> {
    const response = await api_request({
        account,
        method: "GET",
        path: `/streams/${channel_id}/members`,
        schema: subscribers_response_schema,
        ...(signal !== undefined && {signal}),
    });
    return response.subscribers;
}
