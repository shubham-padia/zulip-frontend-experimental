// Requests of the user profile: another user's channels and groups,
// and the administrator's changes to a user, as zulip/zulip's
// web/src/user_profile.ts, peer_data.ts, subscriber_api.ts and
// user_group_edit_members.ts make them (Apache-2.0).

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";

const empty_schema = z.object({});

// The ids of the channels a user is subscribed to, among those the
// current user may see the subscribers of. From feature level 440.
// See https://zulip.com/api/get-user-channels.
export async function get_user_channel_ids(
    account: Account,
    user_id: number,
    signal?: AbortSignal,
): Promise<number[]> {
    const response = await api_request({
        account,
        method: "GET",
        path: `/users/${user_id}/channels`,
        schema: z.object({subscribed_channel_ids: z.array(z.number())}),
        ...(signal !== undefined && {signal}),
    });
    return response.subscribed_channel_ids;
}

// Whether a user is subscribed to a channel, for servers without
// get_user_channel_ids. See
// https://zulip.com/api/get-subscription-status.
export async function get_subscription_status(
    account: Account,
    user_id: number,
    channel_id: number,
    signal?: AbortSignal,
): Promise<boolean> {
    const response = await api_request({
        account,
        method: "GET",
        path: `/users/${user_id}/subscriptions/${channel_id}`,
        schema: z.object({is_subscribed: z.boolean()}),
        ...(signal !== undefined && {signal}),
    });
    return response.is_subscribed;
}

// Subscribes another user to a channel, by its name, as the API
// takes it. See https://zulip.com/api/subscribe.
export async function subscribe_user(
    account: Account,
    channel_name: string,
    user_id: number,
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: "/users/me/subscriptions",
        params: {subscriptions: [{name: channel_name}], principals: [user_id]},
        schema: empty_schema,
        ...(signal !== undefined && {signal}),
    });
}

// See https://zulip.com/api/unsubscribe.
export async function unsubscribe_user(
    account: Account,
    channel_name: string,
    user_id: number,
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: "/users/me/subscriptions",
        params: {subscriptions: [channel_name], principals: [user_id]},
        schema: empty_schema,
        ...(signal !== undefined && {signal}),
    });
}

// Adds users to a user group, or removes them. See
// https://zulip.com/api/update-user-group-members.
export async function update_user_group_members(
    account: Account,
    group_id: number,
    change: {add?: number[]; delete?: number[]},
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: `/user_groups/${group_id}/members`,
        params: change,
        schema: empty_schema,
        ...(signal !== undefined && {signal}),
    });
}

// The value of a custom profile field: a string, or a list of user
// ids for a user field.
export type ProfileDataChange = {id: number; value: string | number[]};

export type UserChange = {
    full_name?: string;
    role?: number;
    profile_data?: ProfileDataChange[];
};

// Changes a user's name or role; bots are changed through the bots
// endpoint, as the web app does. See https://zulip.com/api/update-user
// and https://zulip.com/api/update-bot.
export async function update_user(
    account: Account,
    user_id: number,
    is_bot: boolean,
    change: UserChange,
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: is_bot ? `/bots/${user_id}` : `/users/${user_id}`,
        params: change,
        schema: empty_schema,
        ...(signal !== undefined && {signal}),
    });
}

// What else to do when deactivating a user. The actions are keys
// such as "delete_profile" or "delete_direct_messages".
export type DeactivationOptions = {
    actions?: Partial<Record<string, true>>;
    notification_comment?: string;
};

// See https://zulip.com/api/deactivate-user.
export async function deactivate_user(
    account: Account,
    user_id: number,
    is_bot: boolean,
    options: DeactivationOptions = {},
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: is_bot ? `/bots/${user_id}` : `/users/${user_id}`,
        params: {
            actions: options.actions,
            deactivation_notification_comment: options.notification_comment,
        },
        schema: empty_schema,
        ...(signal !== undefined && {signal}),
    });
}

// Reactivates a user or a bot. See
// https://zulip.com/api/reactivate-user.
export async function reactivate_user(
    account: Account,
    user_id: number,
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: `/users/${user_id}/reactivate`,
        schema: empty_schema,
        ...(signal !== undefined && {signal}),
    });
}
