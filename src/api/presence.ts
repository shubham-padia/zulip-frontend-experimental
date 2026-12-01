// POST /users/me/presence: reports the current user's presence and,
// unless ping_only, fetches others' presence that changed since
// last_update_id. See https://zulip.com/api/update-presence.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";
import {server_presence_schema} from "./register.ts";

const ping_response_schema = z.object({});

const presence_response_schema = z.object({
    presences: z.record(z.string(), server_presence_schema),
    server_timestamp: z.number(),
    presence_last_update_id: z.number(),
});
export type PresenceResponse = z.infer<typeof presence_response_schema>;

type PresenceParams = {
    account: Account;
    status: "active" | "idle";
    // Whether the user used this client since the last request.
    new_user_input: boolean;
    signal: AbortSignal;
};

export async function send_presence_ping(params: PresenceParams): Promise<void> {
    await api_request({
        account: params.account,
        method: "POST",
        path: "/users/me/presence",
        params: {status: params.status, ping_only: true, new_user_input: params.new_user_input},
        schema: ping_response_schema,
        signal: params.signal,
    });
}

export async function fetch_presences(
    params: PresenceParams & {last_update_id: number},
): Promise<PresenceResponse> {
    return api_request({
        account: params.account,
        method: "POST",
        path: "/users/me/presence",
        params: {
            status: params.status,
            ping_only: false,
            new_user_input: params.new_user_input,
            last_update_id: params.last_update_id,
        },
        schema: presence_response_schema,
        signal: params.signal,
    });
}
