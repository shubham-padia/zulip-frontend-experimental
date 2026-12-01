// POST /user_topics: the current user's visibility policy for a
// topic. See https://zulip.com/api/update-user-topic.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";

// visibility_policy is the API's number: 0 for none, 1 muted, 2
// unmuted, 3 followed.
export async function update_user_topic(options: {
    account: Account;
    stream_id: number;
    topic: string;
    visibility_policy: number;
    signal?: AbortSignal;
}): Promise<void> {
    await api_request({
        account: options.account,
        method: "POST",
        path: "/user_topics",
        params: {
            stream_id: options.stream_id,
            topic: options.topic,
            visibility_policy: options.visibility_policy,
        },
        schema: z.object({}),
        ...(options.signal !== undefined && {signal: options.signal}),
    });
}
