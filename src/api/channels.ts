// Requests about channels.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";
import type {channel_topics_policy_schema, group_setting_value_schema} from "./register.ts";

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

// The current user's personal settings for a channel. See
// https://zulip.com/api/update-subscription-settings.
export type SubscriptionProperty =
    | {property: "is_muted"; value: boolean}
    | {property: "pin_to_top"; value: boolean}
    | {property: "color"; value: string}
    | {
          property:
              | "desktop_notifications"
              | "audible_notifications"
              | "push_notifications"
              | "email_notifications"
              | "wildcard_mentions_notify";
          value: boolean;
      };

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
            subscription_data: [{stream_id: channel_id, ...change}],
        },
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}

// Subscribes the current user to a channel, by its name, as the API
// takes it, or with principals, those users. See
// https://zulip.com/api/subscribe.
export async function subscribe_to_channel(
    account: Account,
    channel_name: string,
    signal?: AbortSignal,
    principals?: number[],
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: "/users/me/subscriptions",
        params: {
            subscriptions: [{name: channel_name}],
            ...(principals !== undefined && {principals}),
        },
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}

// Unsubscribes the current user from a channel. See
// https://zulip.com/api/unsubscribe.
export async function unsubscribe_from_channel(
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

export type NewChannel = {
    name: string;
    description: string;
    invite_only: boolean;
    is_web_public: boolean;
    // For a private channel, whether subscribers see the messages
    // sent before they joined.
    history_public_to_subscribers: boolean;
    // The users to subscribe, usually including the current user.
    principals: number[];
    // Whether the server posts about the channel in the
    // organization's new channel announcements channel.
    announce: boolean;
    is_default_stream: boolean;
    // The folder to put the channel in, if any.
    folder_id?: number;
    // The language of code blocks that name none, if not the
    // organization's.
    default_code_block_language?: string;
    // Whether new subscribers get mobile notifications.
    default_push_notifications?: boolean;
    // Whether messages may have no topic, if not as the
    // organization's.
    topics_policy?: z.infer<typeof channel_topics_policy_schema>;
    // How long the server keeps messages, if not as long as the
    // organization's: a number of days, or forever.
    message_retention_days?: number | "unlimited";
    // The channel's group settings, such as can_send_message_group;
    // the server uses its defaults for the others.
    group_settings: Record<string, z.infer<typeof group_setting_value_schema>>;
};

// Creates a channel by subscribing users to a name no channel has.
// For an existing channel, the server subscribes them to it instead,
// so callers check the name first.
export async function create_channel(
    account: Account,
    channel: NewChannel,
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: "/users/me/subscriptions",
        params: {
            subscriptions: [{name: channel.name, description: channel.description}],
            invite_only: channel.invite_only,
            is_web_public: channel.is_web_public,
            history_public_to_subscribers: channel.history_public_to_subscribers,
            principals: channel.principals,
            announce: channel.announce,
            is_default_stream: channel.is_default_stream,
            ...(channel.folder_id !== undefined && {folder_id: channel.folder_id}),
            ...(channel.default_code_block_language !== undefined && {
                default_code_block_language: channel.default_code_block_language,
            }),
            ...(channel.default_push_notifications !== undefined && {
                default_push_notifications: channel.default_push_notifications,
            }),
            // The API takes these two as JSON, so also their strings.
            ...(channel.topics_policy !== undefined && {
                topics_policy: JSON.stringify(channel.topics_policy),
            }),
            ...(channel.message_retention_days !== undefined && {
                message_retention_days: JSON.stringify(channel.message_retention_days),
            }),
            ...channel.group_settings,
        },
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}

const delete_topic_response_schema = z.object({complete: z.boolean()});

// Deletes a batch of a topic's messages, newest first. complete is
// false if the request timed out before the server deleted them
// all, and should then be repeated. See
// https://zulip.com/api/delete-topic.
export async function delete_topic(
    account: Account,
    channel_id: number,
    topic_name: string,
    signal?: AbortSignal,
): Promise<{complete: boolean}> {
    return api_request({
        account,
        method: "POST",
        path: `/streams/${channel_id}/delete_topic`,
        params: {topic_name},
        schema: delete_topic_response_schema,
        ...(signal !== undefined && {signal}),
    });
}

// Changes several of the user's settings for a channel at once, such
// as resetting its notifications.
export type SubscriptionPropertyChange = {stream_id: number} & SubscriptionProperty;

export async function update_subscription_properties(
    account: Account,
    changes: readonly SubscriptionPropertyChange[],
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: "/users/me/subscriptions/properties",
        params: {subscription_data: changes},
        schema: z.object({}),
    });
}

// Changes a channel's name, description, privacy, permissions or
// folder, or unarchives it, with the parameters of
// https://zulip.com/api/update-stream. A group setting's parameter is
// {new, old}, as https://zulip.com/api/group-setting-values says.
export async function update_channel(
    account: Account,
    channel_id: number,
    params: Readonly<Record<string, unknown>>,
): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: `/streams/${channel_id}`,
        // Every value but a plain string is JSON, as encode_params
        // sends it; so are strings that the API takes as JSON, such
        // as message_retention_days's "unlimited".
        params: Object.fromEntries(
            Object.entries(params).map(([key, value]) => [
                key,
                typeof value === "string" && key !== "message_retention_days"
                    ? value
                    : JSON.stringify(value),
            ]),
        ),
        schema: z.object({}),
    });
}

// The address that sends email to a channel as messages, from the
// sender given, or by default the Email Gateway bot; sender_id needs
// feature level 335. See https://zulip.com/api/get-stream-email-address.
export async function get_channel_email_address(
    account: Account,
    channel_id: number,
    sender_id?: number,
): Promise<string> {
    const response = await api_request({
        account,
        method: "GET",
        path: `/streams/${channel_id}/email_address`,
        ...(sender_id !== undefined && {params: {sender_id: String(sender_id)}}),
        schema: z.object({email: z.string()}),
    });
    return response.email;
}

// Archives a channel. See https://zulip.com/api/archive-stream.
export async function archive_channel(account: Account, channel_id: number): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: `/streams/${channel_id}`,
        schema: z.object({}),
    });
}

const subscribe_response_schema = z.object({
    // The channel names each user was subscribed to, and already
    // was, by user id.
    subscribed: z.record(z.string(), z.array(z.string())),
    already_subscribed: z.record(z.string(), z.array(z.string())),
});

export type SubscribeResult = {
    // The users who were subscribed, and those who already were.
    subscribed: number[];
    already_subscribed: number[];
};

// Subscribes users to a channel. From feature level 397, the server
// sends them a notification message only if
// send_new_subscription_messages; before, it always does. See
// https://zulip.com/api/subscribe.
export async function subscribe_users(
    account: Account,
    channel_name: string,
    user_ids: readonly number[],
    options: {send_new_subscription_messages?: boolean} = {},
): Promise<SubscribeResult> {
    const response = await api_request({
        account,
        method: "POST",
        path: "/users/me/subscriptions",
        params: {
            subscriptions: [{name: channel_name}],
            principals: user_ids,
            send_new_subscription_messages: options.send_new_subscription_messages,
        },
        schema: subscribe_response_schema,
    });
    return {
        subscribed: Object.keys(response.subscribed).map(Number),
        already_subscribed: Object.keys(response.already_subscribed).map(Number),
    };
}

// Unsubscribes users from a channel. See
// https://zulip.com/api/unsubscribe.
export async function unsubscribe_users(
    account: Account,
    channel_name: string,
    user_ids: readonly number[],
): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: "/users/me/subscriptions",
        params: {subscriptions: [channel_name], principals: user_ids},
        schema: z.object({}),
    });
}
