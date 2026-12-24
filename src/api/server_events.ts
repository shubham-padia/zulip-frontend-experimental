// The event types this client handles from GET /events, and the
// requests that poll and delete an event queue. Adapted from
// zulip/zulip's web/src/server_event_types.ts (Apache-2.0). See
// https://zulip.com/api/get-events.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";
import {server_draft_schema} from "./drafts.ts";
import {navigation_view_schema} from "./navigation_views.ts";
import {
    channel_folder_schema,
    custom_profile_field_schema,
    group_setting_value_schema,
    muted_users_schema,
    onboarding_steps_schema,
    realm_emoji_schema,
    realm_linkifier_schema,
    saved_snippet_schema,
    server_channel_schema,
    server_presence_schema,
    server_subscription_schema,
    server_user_schema,
    server_user_status_schema,
    server_user_topic_schema,
    user_group_schema,
} from "./register.ts";
import {server_reminder_schema} from "./reminders.ts";
import {server_scheduled_message_schema} from "./scheduled_messages.ts";
import {reaction_type_schema, server_message_schema, topic_link_schema} from "./server_message.ts";

const message_event_schema = z.object({
    id: z.number(),
    type: z.literal("message"),
    message: server_message_schema,
    flags: z.array(z.string()),
    // Only for the client whose queue_id sent the message.
    local_message_id: z.optional(z.string()),
});

const update_message_event_schema = z.object({
    id: z.number(),
    type: z.literal("update_message"),
    message_id: z.number(),
    message_ids: z.array(z.number()),
    flags: z.array(z.string()),
    edit_timestamp: z.number(),
    // Who made the change; null for one the server made itself.
    user_id: z.optional(z.nullable(z.number())),
    rendering_only: z.boolean(),
    rendered_content: z.optional(z.string()),
    // Sent with rendered_content.
    is_me_message: z.optional(z.boolean()),
    stream_id: z.optional(z.number()),
    new_stream_id: z.optional(z.number()),
    propagate_mode: z.optional(z.enum(["change_one", "change_later", "change_all"])),
    // The server sends the topic as "subject".
    orig_subject: z.optional(z.string()),
    subject: z.optional(z.string()),
    // Sent with a new topic.
    topic_links: z.optional(z.array(topic_link_schema)),
});
export type UpdateMessageEvent = z.infer<typeof update_message_event_schema>;

const delete_message_event_schema = z.object({
    id: z.number(),
    type: z.literal("delete_message"),
    message_type: z.enum(["stream", "private"]),
    // The bulk_message_deletion capability sends message_ids.
    message_ids: z.array(z.number()),
    stream_id: z.optional(z.number()),
    topic: z.optional(z.string()),
});

const reaction_event_schema = z.object({
    id: z.number(),
    type: z.literal("reaction"),
    op: z.enum(["add", "remove"]),
    message_id: z.number(),
    user_id: z.number(),
    emoji_name: z.string(),
    emoji_code: z.string(),
    reaction_type: reaction_type_schema,
});

const submessage_event_schema = z.object({
    id: z.number(),
    type: z.literal("submessage"),
    submessage_id: z.number(),
    message_id: z.number(),
    sender_id: z.number(),
    msg_type: z.string(),
    content: z.string(),
});

export const message_details_schema = z.record(
    z.string(),
    z.discriminatedUnion("type", [
        // mentioned is present, and true, only for messages that
        // mention the user.
        z.object({
            type: z.literal("private"),
            user_ids: z.array(z.number()),
            mentioned: z.optional(z.boolean()),
        }),
        z.object({
            type: z.literal("stream"),
            stream_id: z.number(),
            topic: z.string(),
            mentioned: z.optional(z.boolean()),
        }),
    ]),
);
export type MessageDetails = z.infer<typeof message_details_schema>;

const update_message_flags_event_schema = z.discriminatedUnion("op", [
    z.object({
        id: z.number(),
        type: z.literal("update_message_flags"),
        op: z.literal("add"),
        flag: z.string(),
        messages: z.array(z.number()),
        all: z.boolean(),
    }),
    z.object({
        id: z.number(),
        type: z.literal("update_message_flags"),
        op: z.literal("remove"),
        flag: z.string(),
        messages: z.array(z.number()),
        // Only for the "read" flag.
        message_details: z.optional(message_details_schema),
    }),
]);

const subscription_event_schema = z.discriminatedUnion("op", [
    z.object({
        id: z.number(),
        type: z.literal("subscription"),
        op: z.literal("add"),
        // With the ids of the channel's subscribers, which the
        // server may leave out.
        subscriptions: z.array(
            z.extend(server_subscription_schema, {subscribers: z.optional(z.array(z.number()))}),
        ),
    }),
    z.object({
        id: z.number(),
        type: z.literal("subscription"),
        op: z.literal("remove"),
        subscriptions: z.array(z.object({stream_id: z.number()})),
    }),
    z.object({
        id: z.number(),
        type: z.literal("subscription"),
        op: z.enum(["peer_add", "peer_remove"]),
        stream_ids: z.array(z.number()),
        user_ids: z.array(z.number()),
    }),
    z.object({
        id: z.number(),
        type: z.literal("subscription"),
        op: z.literal("update"),
        stream_id: z.number(),
        property: z.string(),
        value: z.unknown(),
    }),
]);

const stream_event_schema = z.discriminatedUnion("op", [
    // A channel the user can now see, as a new or unarchived channel,
    // or one they gained access to.
    z.object({
        id: z.number(),
        type: z.literal("stream"),
        op: z.literal("create"),
        streams: z.array(server_channel_schema),
    }),
    z.object({
        id: z.number(),
        type: z.literal("stream"),
        op: z.literal("update"),
        stream_id: z.number(),
        property: z.string(),
        value: z.unknown(),
        // Sent with changes to invite_only.
        is_web_public: z.optional(z.boolean()),
        history_public_to_subscribers: z.optional(z.boolean()),
        // Sent with changes to description.
        rendered_description: z.optional(z.string()),
    }),
    z.object({
        id: z.number(),
        type: z.literal("stream"),
        op: z.literal("delete"),
        stream_ids: z.array(z.number()),
    }),
]);

const channel_folder_event_schema = z.discriminatedUnion("op", [
    z.object({
        id: z.number(),
        type: z.literal("channel_folder"),
        op: z.literal("add"),
        channel_folder: channel_folder_schema,
    }),
    z.object({
        id: z.number(),
        type: z.literal("channel_folder"),
        op: z.literal("update"),
        channel_folder_id: z.number(),
        data: z.object({
            name: z.optional(z.string()),
            description: z.optional(z.string()),
            rendered_description: z.optional(z.string()),
            is_archived: z.optional(z.boolean()),
        }),
    }),
    // From feature level 418.
    z.object({
        id: z.number(),
        type: z.literal("channel_folder"),
        op: z.literal("reorder"),
        order: z.array(z.number()),
    }),
]);

const realm_user_event_schema = z.discriminatedUnion("op", [
    z.object({
        id: z.number(),
        type: z.literal("realm_user"),
        op: z.literal("add"),
        person: server_user_schema,
    }),
    z.object({
        id: z.number(),
        type: z.literal("realm_user"),
        op: z.literal("update"),
        // Each update event carries the user_id and the changed fields.
        person: z.object({
            user_id: z.number(),
            full_name: z.optional(z.string()),
            new_email: z.optional(z.string()),
            avatar_url: z.nullish(z.string()),
            avatar_version: z.optional(z.number()),
            is_active: z.optional(z.boolean()),
            role: z.optional(z.number()),
            delivery_email: z.nullish(z.string()),
            timezone: z.optional(z.string()),
            bot_owner_id: z.nullish(z.number()),
            // Always false: the owner of an imported account claimed it.
            is_imported_stub: z.optional(z.boolean()),
            // A changed custom profile field; a null value clears it.
            custom_profile_field: z.optional(
                z.object({
                    id: z.number(),
                    value: z.nullable(z.string()),
                    rendered_value: z.nullish(z.string()),
                }),
            ),
        }),
    }),
    z.object({
        id: z.number(),
        type: z.literal("realm_user"),
        op: z.literal("remove"),
        person: z.object({user_id: z.number()}),
    }),
]);

const realm_event_schema = z.discriminatedUnion("op", [
    z.object({
        id: z.number(),
        type: z.literal("realm"),
        op: z.literal("update"),
        property: z.string(),
        value: z.unknown(),
    }),
    z.object({
        id: z.number(),
        type: z.literal("realm"),
        op: z.literal("update_dict"),
        property: z.string(),
        data: z.record(z.string(), z.unknown()),
    }),
    z.object({
        id: z.number(),
        type: z.literal("realm"),
        op: z.literal("deactivated"),
        realm_id: z.number(),
    }),
]);

const realm_emoji_event_schema = z.discriminatedUnion("op", [
    // With the individual_emoji_changes capability, from feature
    // level 491.
    z.object({
        id: z.number(),
        type: z.literal("realm_emoji"),
        op: z.literal("add"),
        emoji: realm_emoji_schema,
    }),
    z.object({
        id: z.number(),
        type: z.literal("realm_emoji"),
        op: z.literal("update_one"),
        emoji_id: z.string(),
        data: z.object({deactivated: z.optional(z.boolean())}),
    }),
    // Every custom emoji, from older servers.
    z.object({
        id: z.number(),
        type: z.literal("realm_emoji"),
        op: z.literal("update"),
        realm_emoji: z.record(z.string(), realm_emoji_schema),
    }),
]);

const realm_linkifiers_event_schema = z.object({
    id: z.number(),
    type: z.literal("realm_linkifiers"),
    realm_linkifiers: z.array(realm_linkifier_schema),
});

// The current user added, edited or deleted a saved snippet.
const saved_snippets_event_schema = z.union([
    z.object({
        id: z.number(),
        type: z.literal("saved_snippets"),
        op: z.enum(["add", "update"]),
        saved_snippet: saved_snippet_schema,
    }),
    z.object({
        id: z.number(),
        type: z.literal("saved_snippets"),
        op: z.literal("remove"),
        saved_snippet_id: z.number(),
    }),
]);

// The current user configured, changed or removed a navigation
// view.
const navigation_view_event_schema = z.union([
    z.object({
        id: z.number(),
        type: z.literal("navigation_view"),
        op: z.literal("add"),
        navigation_view: navigation_view_schema,
    }),
    z.object({
        id: z.number(),
        type: z.literal("navigation_view"),
        op: z.literal("update"),
        fragment: z.string(),
        data: z.object({
            name: z.optional(z.nullable(z.string())),
            is_pinned: z.optional(z.nullable(z.boolean())),
        }),
    }),
    z.object({
        id: z.number(),
        type: z.literal("navigation_view"),
        op: z.literal("remove"),
        fragment: z.string(),
    }),
]);

const user_group_members_schema = {
    id: z.number(),
    type: z.literal("user_group"),
    group_id: z.number(),
    user_ids: z.array(z.number()),
};
const user_group_subgroups_schema = {
    id: z.number(),
    type: z.literal("user_group"),
    group_id: z.number(),
    direct_subgroup_ids: z.array(z.number()),
};

const user_group_event_schema = z.discriminatedUnion("op", [
    z.object({
        id: z.number(),
        type: z.literal("user_group"),
        op: z.literal("add"),
        group: user_group_schema,
    }),
    z.object({
        id: z.number(),
        type: z.literal("user_group"),
        op: z.literal("update"),
        group_id: z.number(),
        // The changed properties, among others the client ignores.
        data: z.object({
            name: z.optional(z.string()),
            description: z.optional(z.string()),
            can_mention_group: z.optional(group_setting_value_schema),
            can_manage_group: z.optional(group_setting_value_schema),
            can_add_members_group: z.optional(group_setting_value_schema),
            can_remove_members_group: z.optional(group_setting_value_schema),
            can_join_group: z.optional(group_setting_value_schema),
            can_leave_group: z.optional(group_setting_value_schema),
            deactivated: z.optional(z.boolean()),
        }),
    }),
    z.object({...user_group_members_schema, op: z.literal("add_members")}),
    z.object({...user_group_members_schema, op: z.literal("remove_members")}),
    z.object({...user_group_subgroups_schema, op: z.literal("add_subgroups")}),
    z.object({...user_group_subgroups_schema, op: z.literal("remove_subgroups")}),
    z.object({
        id: z.number(),
        type: z.literal("user_group"),
        op: z.literal("remove"),
        group_id: z.number(),
    }),
]);

const user_settings_event_schema = z.object({
    id: z.number(),
    type: z.literal("user_settings"),
    op: z.literal("update"),
    property: z.string(),
    value: z.unknown(),
});

// Drafts the user added, edited or deleted, in any client.
const drafts_event_schema = z.discriminatedUnion("op", [
    z.object({
        id: z.number(),
        type: z.literal("drafts"),
        op: z.literal("add"),
        drafts: z.array(server_draft_schema),
    }),
    z.object({
        id: z.number(),
        type: z.literal("drafts"),
        op: z.literal("update"),
        draft: server_draft_schema,
    }),
    z.object({
        id: z.number(),
        type: z.literal("drafts"),
        op: z.literal("remove"),
        draft_id: z.number(),
    }),
]);

const user_topic_event_schema = z.extend(server_user_topic_schema, {
    id: z.number(),
    type: z.literal("user_topic"),
});

// The whole new list of users the current user muted.
const muted_users_event_schema = z.object({
    id: z.number(),
    type: z.literal("muted_users"),
    muted_users: muted_users_schema,
});

// The whole new list of onboarding steps to show the user.
const onboarding_steps_event_schema = z.object({
    id: z.number(),
    type: z.literal("onboarding_steps"),
    onboarding_steps: onboarding_steps_schema,
});

// A user came back online. Servers before feature level 419 send the
// legacy format, without the simplified_presence_events capability.
const presence_event_schema = z.union([
    z.object({
        id: z.number(),
        type: z.literal("presence"),
        presences: z.record(z.string(), server_presence_schema),
    }),
    z.object({
        id: z.number(),
        type: z.literal("presence"),
        user_id: z.number(),
        server_timestamp: z.number(),
        presence: z.record(
            z.string(),
            z.object({status: z.enum(["active", "idle"]), timestamp: z.number()}),
        ),
    }),
]);

const user_status_event_schema = z.extend(server_user_status_schema, {
    id: z.number(),
    type: z.literal("user_status"),
    user_id: z.number(),
});

// The organization's whole new list of custom profile fields.
const custom_profile_fields_event_schema = z.object({
    id: z.number(),
    type: z.literal("custom_profile_fields"),
    fields: z.array(custom_profile_field_schema),
});

// Another user started or stopped typing to the current user. The
// server also sends the typist their own events.
const typing_user_schema = z.object({user_id: z.number(), email: z.string()});
const typing_event_schema = z.union([
    z.object({
        id: z.number(),
        type: z.literal("typing"),
        op: z.enum(["start", "stop"]),
        message_type: z.literal("stream"),
        sender: typing_user_schema,
        stream_id: z.number(),
        topic: z.string(),
    }),
    z.object({
        id: z.number(),
        type: z.literal("typing"),
        op: z.enum(["start", "stop"]),
        message_type: z.literal("direct"),
        sender: typing_user_schema,
        // All participants, including the typist and the current
        // user.
        recipients: z.array(typing_user_schema),
    }),
]);
export type TypingEvent = z.infer<typeof typing_event_schema>;

// A user started or stopped editing a message the current user can
// see. The server also sends the editor their own events. New in
// feature level 351.
const typing_edit_message_event_schema = z.object({
    id: z.number(),
    type: z.literal("typing_edit_message"),
    op: z.enum(["start", "stop"]),
    sender_id: z.number(),
    message_id: z.number(),
});
export type TypingEditMessageEvent = z.infer<typeof typing_edit_message_event_schema>;
// A message that the user asked the server to render, with previews
// of the websites it links to, once the server fetched them. New in
// feature level 513.
const url_embed_data_event_schema = z.object({
    id: z.number(),
    type: z.literal("url_embed_data"),
    content: z.string(),
    rendered_content: z.string(),
});
const scheduled_messages_event_schema = z.discriminatedUnion("op", [
    z.object({
        id: z.number(),
        type: z.literal("scheduled_messages"),
        op: z.literal("add"),
        scheduled_messages: z.array(server_scheduled_message_schema),
    }),
    z.object({
        id: z.number(),
        type: z.literal("scheduled_messages"),
        op: z.literal("update"),
        scheduled_message: server_scheduled_message_schema,
    }),
    // When the message is sent, or deleted.
    z.object({
        id: z.number(),
        type: z.literal("scheduled_messages"),
        op: z.literal("remove"),
        scheduled_message_id: z.number(),
    }),
]);

const default_streams_event_schema = z.object({
    id: z.number(),
    type: z.literal("default_streams"),
    default_streams: z.array(z.number()),
});

// The server restarted, as it does when it is upgraded.
const restart_event_schema = z.object({
    id: z.number(),
    type: z.literal("restart"),
    zulip_feature_level: z.number(),
});

// The server has new code for its web clients.
const web_reload_client_event_schema = z.object({
    id: z.number(),
    type: z.literal("web_reload_client"),
    immediate: z.boolean(),
});

const reminders_event_schema = z.discriminatedUnion("op", [
    z.object({
        id: z.number(),
        type: z.literal("reminders"),
        op: z.literal("add"),
        reminders: z.array(server_reminder_schema),
    }),
    // When the reminder is sent, or deleted.
    z.object({
        id: z.number(),
        type: z.literal("reminders"),
        op: z.literal("remove"),
        reminder_id: z.number(),
    }),
]);

const heartbeat_event_schema = z.object({id: z.number(), type: z.literal("heartbeat")});

export const server_event_schema = z.union([
    message_event_schema,
    update_message_event_schema,
    delete_message_event_schema,
    reaction_event_schema,
    submessage_event_schema,
    update_message_flags_event_schema,
    subscription_event_schema,
    stream_event_schema,
    channel_folder_event_schema,
    realm_user_event_schema,
    realm_event_schema,
    realm_emoji_event_schema,
    realm_linkifiers_event_schema,
    saved_snippets_event_schema,
    navigation_view_event_schema,
    user_group_event_schema,
    user_settings_event_schema,
    drafts_event_schema,
    user_topic_event_schema,
    muted_users_event_schema,
    onboarding_steps_event_schema,
    presence_event_schema,
    user_status_event_schema,
    custom_profile_fields_event_schema,
    typing_event_schema,
    typing_edit_message_event_schema,
    url_embed_data_event_schema,
    scheduled_messages_event_schema,
    default_streams_event_schema,
    restart_event_schema,
    web_reload_client_event_schema,
    reminders_event_schema,
    heartbeat_event_schema,
]);
export type ServerEvent = z.infer<typeof server_event_schema>;

// Events are checked one at a time, so that one event of an unknown
// type or shape does not stop the others from applying.
const event_id_schema = z.looseObject({id: z.number()});
const get_events_response_schema = z.object({events: z.array(event_id_schema)});

export type EventBatch = {
    // The highest event id in the response, handled or not.
    last_event_id: number | undefined;
    events: ServerEvent[];
    // Every event, validated only by its id, for the settings
    // overlay's own reducers (src/settings/settings_data.ts).
    raw_events: Record<string, unknown>[];
};

export function parse_events(raw_events: z.infer<typeof event_id_schema>[]): EventBatch {
    let last_event_id: number | undefined;
    const events: ServerEvent[] = [];
    for (const raw_event of raw_events) {
        last_event_id = Math.max(last_event_id ?? raw_event.id, raw_event.id);
        const parsed = server_event_schema.safeParse(raw_event);
        if (parsed.success) {
            events.push(parsed.data);
        }
    }
    return {last_event_id, events, raw_events};
}

export async function get_events(options: {
    account: Account;
    queue_id: string;
    last_event_id: number;
    dont_block: boolean;
    signal: AbortSignal;
}): Promise<EventBatch> {
    const response = await api_request({
        account: options.account,
        method: "GET",
        path: "/events",
        params: {
            queue_id: options.queue_id,
            last_event_id: options.last_event_id,
            dont_block: options.dont_block,
        },
        schema: get_events_response_schema,
        signal: options.signal,
    });
    return parse_events(response.events);
}

export async function delete_queue(
    account: Account,
    queue_id: string,
    options: {signal?: AbortSignal; keepalive?: boolean} = {},
): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: "/events",
        params: {queue_id},
        schema: z.object({}),
        ...options,
    });
}
