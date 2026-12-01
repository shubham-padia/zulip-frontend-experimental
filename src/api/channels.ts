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

// The current user's personal settings for a channel that the
// popovers change. See https://zulip.com/api/update-subscription-settings.
export type SubscriptionProperty =
    | {property: "is_muted"; value: boolean}
    | {property: "pin_to_top"; value: boolean}
    | {property: "color"; value: string};

export async function update_subscription_property(
    account: Account,
    channel_id: number,
    change: SubscriptionProperty,
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: "/users/me/subscriptions/properties",
        params: {
            subscription_data: [
                {stream_id: channel_id, property: change.property, value: change.value},
            ],
        },
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}

// Unsubscribes the current user from a channel, by name, as the web
// app does. See https://zulip.com/api/unsubscribe.
export async function delete_subscription(
    account: Account,
    channel_name: string,
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: "/users/me/subscriptions",
        params: {subscriptions: [channel_name]},
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}
