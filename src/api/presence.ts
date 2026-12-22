// POST /users/me/presence: reports the current user's presence and,
// unless ping_only, fetches others' presence that changed since
// last_update_id. See https://zulip.com/api/update-presence. And
// GET /users/{user_id}/presence, for one user's.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";
import {server_presence_schema} from "./register.ts";
import type {ServerPresence} from "./register.ts";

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
    params: PresenceParams & {
        last_update_id: number;
        // How long ago a user may have been active to be included, if
        // not the server's default of two weeks.
        history_limit_days?: number;
    },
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
            ...(params.history_limit_days !== undefined && {
                history_limit_days: params.history_limit_days,
            }),
        },
        schema: presence_response_schema,
        signal: params.signal,
    });
}

const user_presence_response_schema = z.object({
    // From feature level 497.
    server_timestamp: z.optional(z.number()),
    presence: z.object({
        // From feature level 487.
        active_timestamp: z.optional(z.number()),
        idle_timestamp: z.optional(z.number()),
        // The legacy format, without the above before feature level
        // 487.
        aggregated: z.optional(
            z.object({
                status: z.enum(["active", "idle", "offline"]),
                timestamp: z.number(),
            }),
        ),
    }),
});

// GET /users/{user_id}/presence: one user's presence, as the web
// app's user card asks for it when the client has none. Fails when
// the server has no presence data for the user. See
// https://zulip.com/api/get-user-presence.
export async function fetch_user_presence(
    account: Account,
    user_id: number,
    signal?: AbortSignal,
): Promise<{presence: ServerPresence; server_timestamp: number | undefined}> {
    const response = await api_request({
        account,
        method: "GET",
        path: `/users/${user_id}/presence`,
        schema: user_presence_response_schema,
        ...(signal !== undefined && {signal}),
    });
    const {active_timestamp, idle_timestamp, aggregated} = response.presence;
    if (
        active_timestamp !== undefined ||
        idle_timestamp !== undefined ||
        aggregated === undefined
    ) {
        return {
            presence: {active_timestamp, idle_timestamp},
            server_timestamp: response.server_timestamp,
        };
    }
    // The legacy format has the latest status and when it was
    // reported, as legacy presence events do; offline means that was
    // long enough ago.
    return {
        presence: {
            active_timestamp: aggregated.status === "idle" ? undefined : aggregated.timestamp,
            idle_timestamp: aggregated.timestamp,
        },
        server_timestamp: response.server_timestamp,
    };
}
