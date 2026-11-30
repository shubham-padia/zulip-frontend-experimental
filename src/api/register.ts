// POST /register: the initial state and an event queue, in one
// atomic request. See https://zulip.com/api/register-queue.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";

// The state and events this client uses. Request nothing more:
// each type adds to the response size and the server load.
export const fetch_event_types = [
    "message",
    "realm",
    "realm_user",
    "subscription",
    "update_message_flags",
];

export const event_types = [
    "delete_message",
    "message",
    "reaction",
    "realm",
    "realm_user",
    "stream",
    "subscription",
    "update_message",
    "update_message_flags",
];

export const client_capabilities = {
    notification_settings_null: true,
    bulk_message_deletion: true,
    // Users and messages need an avatar URL, as this client does
    // not use GET /avatar/{user_id} yet.
    user_avatar_url_field_optional: false,
    stream_typing_notifications: true,
    user_settings_object: true,
    linkifier_url_template: true,
    user_list_incomplete: true,
    include_deactivated_groups: true,
    // Without it, the server sends a channel delete event when a
    // channel is archived, which the client handles.
    archived_channels: false,
    empty_topic_name: true,
    simplified_presence_events: true,
    individual_emoji_changes: true,
};

export const server_user_schema = z.object({
    user_id: z.number(),
    full_name: z.string(),
    email: z.string(),
    avatar_url: z.nullish(z.string()),
    is_bot: z.boolean(),
});
export type ServerUser = z.infer<typeof server_user_schema>;

export const server_subscription_schema = z.object({
    stream_id: z.number(),
    name: z.string(),
    description: z.string(),
    color: z.string(),
    invite_only: z.boolean(),
    is_web_public: z.boolean(),
    is_muted: z.boolean(),
    pin_to_top: z.boolean(),
});
export type ServerSubscription = z.infer<typeof server_subscription_schema>;

const unread_ids_schema = z.array(z.number());

export const unread_msgs_schema = z.object({
    pms: z.array(z.object({other_user_id: z.number(), unread_message_ids: unread_ids_schema})),
    streams: z.array(
        z.object({
            stream_id: z.number(),
            topic: z.string(),
            unread_message_ids: unread_ids_schema,
        }),
    ),
    huddles: z.array(
        z.object({user_ids_string: z.string(), unread_message_ids: unread_ids_schema}),
    ),
    mentions: unread_ids_schema,
    old_unreads_missing: z.boolean(),
});
export type UnreadMsgs = z.infer<typeof unread_msgs_schema>;

export const register_response_schema = z.object({
    queue_id: z.string(),
    last_event_id: z.number(),
    zulip_feature_level: z.number(),
    // From "realm".
    realm_name: z.string(),
    realm_icon_url: z.string(),
    max_message_length: z.number(),
    max_topic_length: z.number(),
    // From feature level 392; before, the deprecated
    // realm_mandatory_topics.
    realm_topics_policy: z.optional(z.enum(["allow_empty_topic", "disable_empty_topic"])),
    realm_mandatory_topics: z.optional(z.boolean()),
    realm_empty_topic_display_name: z.string(),
    event_queue_longpoll_timeout_seconds: z.optional(z.number()),
    // From "realm_user".
    user_id: z.number(),
    realm_users: z.array(server_user_schema),
    realm_non_active_users: z.array(server_user_schema),
    cross_realm_bots: z.array(server_user_schema),
    // From "subscription".
    subscriptions: z.array(server_subscription_schema),
    // From "message".
    max_message_id: z.number(),
    // From "message" with "update_message_flags".
    unread_msgs: unread_msgs_schema,
});
export type RegisterResponse = z.infer<typeof register_response_schema>;

export async function register(account: Account, signal?: AbortSignal): Promise<RegisterResponse> {
    return api_request({
        account,
        method: "POST",
        path: "/register",
        params: {
            apply_markdown: true,
            client_gravatar: false,
            include_subscribers: "false",
            fetch_event_types,
            event_types,
            client_capabilities,
        },
        schema: register_response_schema,
        ...(signal !== undefined && {signal}),
    });
}
