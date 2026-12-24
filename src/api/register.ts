// POST /register: the initial state and an event queue, in one
// atomic request. See https://zulip.com/api/register-queue.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";
import {server_draft_schema} from "./drafts.ts";
import {navigation_view_schema} from "./navigation_views.ts";
import {server_reminder_schema} from "./reminders.ts";
import {server_scheduled_message_schema} from "./scheduled_messages.ts";
import {reaction_type_schema} from "./server_message.ts";

// The oldest server this client supports, by API feature level:
// Zulip 10.0, as zulip-flutter's kMinSupportedZulipFeatureLevel.
// Code may assume every API change up to this level; changes after
// it need a fallback.
export const min_zulip_feature_level = 371;

// The server is older than min_zulip_feature_level. It registered a
// queue anyway, which the caller should delete.
export class UnsupportedServerError extends Error {
    readonly zulip_feature_level: number;
    readonly queue_id: string | null;

    constructor(zulip_feature_level: number, queue_id: string | null) {
        super(
            `This Zulip server is too old: feature level ${zulip_feature_level}, ` +
                `but this client needs ${min_zulip_feature_level} (Zulip 10.0) or later.`,
        );
        this.name = "UnsupportedServerError";
        this.zulip_feature_level = zulip_feature_level;
        this.queue_id = queue_id;
    }
}

// The state and events this client uses. Request nothing more:
// each type adds to the response size and the server load.
export const fetch_event_types = [
    // From feature level 389; older servers ignore unknown types.
    "channel_folders",
    "custom_profile_fields",
    "default_streams",
    "drafts",
    // The GIF providers' API keys; only configured ones are sent.
    "giphy",
    // From feature level 486.
    "klipy",
    "message",
    "muted_users",
    // From feature level 390.
    "navigation_views",
    "onboarding_steps",
    "presence",
    "realm",
    "realm_emoji",
    // For the "Generate URL for an integration" dialog.
    "realm_incoming_webhook_bots",
    "realm_linkifiers",
    "realm_user",
    "realm_user_groups",
    "recent_private_conversations",
    // From feature level 399.
    "reminders",
    "saved_snippets",
    "scheduled_messages",
    "starred_messages",
    "subscription",
    // From feature level 442.
    "tenor",
    "update_message_flags",
    "user_settings",
    "user_status",
    "user_topic",
    // The words the server's full-text search leaves out, which
    // the empty search results name.
    "stop_words",
    // For the settings overlay, kept raw in AppState.settings_data.
    "alert_words",
    // Whether the server has a GIF service, for the GIF picker
    // setting.
    "giphy",
    "klipy",
    // From feature level 363. Whether a request for sponsorship is
    // waiting, for the gear menu.
    "realm_billing",
    "realm_bot",
    "realm_domains",
    // The bots that the server can run, for adding one.
    "realm_embedded_bots",
    "realm_playgrounds",
    "realm_user_settings_defaults",
    "tenor",
    // Whether the user finished the OAuth flow of each call
    // provider that needs one, for the compose box's call buttons.
    "video_calls",
];

export const event_types = [
    "channel_folder",
    "custom_profile_fields",
    "default_streams",
    "delete_message",
    "drafts",
    "message",
    "muted_users",
    "navigation_view",
    "onboarding_steps",
    "presence",
    "reaction",
    "realm",
    "realm_emoji",
    "realm_linkifiers",
    "realm_user",
    "reminders",
    "restart",
    "saved_snippets",
    "scheduled_messages",
    "stream",
    "submessage",
    "subscription",
    "typing",
    // From feature level 351.
    "typing_edit_message",
    "update_message",
    "update_message_flags",
    // From feature level 513.
    "url_embed_data",
    "user_group",
    "user_settings",
    "user_status",
    "user_topic",
    // From feature level 240.
    "web_reload_client",
    // For the settings overlay; see fetch_event_types.
    "alert_words",
    "attachment",
    "invites_changed",
    "realm_bot",
    "realm_domains",
    "realm_export",
    "realm_export_consent",
    "realm_playgrounds",
    "realm_user_settings_defaults",
    // For the compose box's call buttons; see fetch_event_types.
    "has_google_meet_token",
    "has_webex_token",
    "has_zoom_token",
];

export const client_capabilities = {
    notification_settings_null: true,
    bulk_message_deletion: true,
    // In large organizations, the server leaves out the URLs of people
    // who are not active, which are much of the response. Their
    // pictures are at /avatar/{user_id}.
    user_avatar_url_field_optional: true,
    stream_typing_notifications: true,
    user_settings_object: true,
    linkifier_url_template: true,
    user_list_incomplete: true,
    include_deactivated_groups: true,
    // Archived channels come with the others, marked is_archived, and
    // archiving or unarchiving one is an update event from feature
    // level 378; before, the server sends a delete event.
    archived_channels: true,
    empty_topic_name: true,
    simplified_presence_events: true,
    individual_emoji_changes: true,
};

export const server_user_schema = z.object({
    user_id: z.number(),
    full_name: z.string(),
    email: z.string(),
    avatar_url: z.nullish(z.string()),
    avatar_version: z.optional(z.number()),
    is_bot: z.boolean(),
    is_guest: z.boolean(),
    // 100 owner, 200 administrator, 300 moderator, 400 member or 600
    // guest.
    role: z.number(),
    // The real email, where the current user may see it.
    delivery_email: z.nullish(z.string()),
    // An IANA time zone name, or "" if unknown.
    timezone: z.optional(z.string()),
    // Values of custom profile fields, by field id, with the HTML
    // the server renders for text fields. Bots have none.
    profile_data: z.optional(
        z.record(z.string(), z.object({value: z.string(), rendered_value: z.nullish(z.string())})),
    ),
    // An ISO 8601 time, such as "2026-11-30T15:52+00:00".
    date_joined: z.optional(z.string()),
    // For bots: 1 generic, 2 incoming webhook, 3 outgoing webhook or
    // 4 embedded, and the user who owns the bot, if any.
    bot_type: z.nullish(z.number()),
    bot_owner_id: z.nullish(z.number()),
    // Only on the bots of cross_realm_bots.
    is_system_bot: z.optional(z.boolean()),
    // An account created by an import, which its owner has not
    // claimed yet. From feature level 433.
    is_imported_stub: z.optional(z.boolean()),
    is_deleted: z.optional(z.boolean()),
});
export type ServerUser = z.infer<typeof server_user_schema>;

// What a group setting may be set to, and its value in a new
// organization, channel or group.
export const group_permission_setting_config_schema = z.object({
    require_system_group: z.boolean(),
    allow_internet_group: z.boolean(),
    allow_nobody_group: z.boolean(),
    allow_everyone_group: z.boolean(),
    default_group_name: z.string(),
    allowed_system_groups: z.array(z.string()),
});
export type GroupPermissionSettingConfig = z.infer<typeof group_permission_setting_config_schema>;

const group_permission_setting_configs_schema = z.record(
    z.string(),
    group_permission_setting_config_schema,
);

export const group_setting_value_schema = z.union([
    z.number(),
    z.object({direct_members: z.array(z.number()), direct_subgroups: z.array(z.number())}),
]);

export const channel_topics_policy_schema = z.enum([
    "inherit",
    "allow_empty_topic",
    "disable_empty_topic",
    // From feature level 404.
    "empty_topic_only",
]);

// A channel, as the server describes it to every user who can see
// it, subscribed or not.
export const server_channel_schema = z.object({
    stream_id: z.number(),
    name: z.string(),
    description: z.string(),
    rendered_description: z.string(),
    invite_only: z.boolean(),
    is_web_public: z.boolean(),
    // From feature level 389.
    folder_id: z.optional(z.nullable(z.number())),
    is_recently_active: z.boolean(),
    // From feature level 392; before, every channel followed the
    // realm's policy.
    topics_policy: z.optional(channel_topics_policy_schema),
    // From feature level 530.
    default_code_block_language: z.optional(z.string()),
    // From feature level 394.
    subscriber_count: z.optional(z.number()),
    // Who may subscribe themselves, and who may subscribe anyone.
    can_subscribe_group: group_setting_value_schema,
    can_add_subscribers_group: group_setting_value_schema,
    // Who may unsubscribe others.
    // Who may administer the channel, and so move and delete its
    // messages.
    can_administer_channel_group: group_setting_value_schema,
    // From feature level 396; before, only the realm's settings
    // allowed moving messages.
    can_move_messages_out_of_channel_group: z.optional(group_setting_value_schema),
    can_move_messages_within_channel_group: z.optional(group_setting_value_schema),
    // From feature level 407; before, only the realm's settings
    // allowed deleting messages.
    can_delete_any_message_group: z.optional(group_setting_value_schema),
    can_delete_own_message_group: z.optional(group_setting_value_schema),
    // From feature level 402; before, only the realm's setting
    // allowed resolving topics.
    can_resolve_topics_group: z.optional(group_setting_value_schema),
    can_send_message_group: group_setting_value_schema,
    can_remove_subscribers_group: group_setting_value_schema,
    // From feature level 441.
    can_create_topic_group: z.optional(group_setting_value_schema),
    history_public_to_subscribers: z.boolean(),
    // In seconds since the epoch.
    date_created: z.number(),
    creator_id: z.nullable(z.number()),
    // Null follows the organization's setting; -1 is forever.
    message_retention_days: z.nullable(z.number()),
    // Null for a channel too new to say.
    stream_weekly_traffic: z.nullable(z.number()),
    // From feature level 507.
    default_push_notifications: z.optional(z.boolean()),
    is_archived: z.boolean(),
});
export type ServerChannel = z.infer<typeof server_channel_schema>;

// A channel the current user is subscribed to, with their own
// settings for it.
export const server_subscription_schema = z.extend(server_channel_schema, {
    color: z.string(),
    is_muted: z.boolean(),
    pin_to_top: z.boolean(),
    // null follows the user's setting for all channels, with the
    // notification_settings_null capability.
    desktop_notifications: z.nullable(z.boolean()),
    audible_notifications: z.nullable(z.boolean()),
    push_notifications: z.nullable(z.boolean()),
    email_notifications: z.nullable(z.boolean()),
    wildcard_mentions_notify: z.nullable(z.boolean()),
});
export type ServerSubscription = z.infer<typeof server_subscription_schema>;

// The user's visibility policy for a topic: 1 muted, 2 unmuted, 3
// followed, and, in events, 0 for none.
export const server_user_topic_schema = z.object({
    stream_id: z.number(),
    topic_name: z.string(),
    last_updated: z.number(),
    visibility_policy: z.number(),
});
export type ServerUserTopic = z.infer<typeof server_user_topic_schema>;

// A custom profile field of the organization. See
// https://zulip.com/help/custom-profile-fields.
export const custom_profile_field_schema = z.object({
    id: z.number(),
    // 1 short text, 2 long text, 3 list of options, 4 date, 5 link,
    // 6 users, 7 external account, 8 pronouns.
    type: z.number(),
    order: z.number(),
    name: z.string(),
    hint: z.string(),
    // JSON: the options of a list of options, or an external
    // account's subtype and URL pattern.
    field_data: z.string(),
    // From feature level 146, below the client's minimum.
    display_in_profile_summary: z.optional(z.boolean()),
    // Added in feature level 244.
    required: z.optional(z.boolean()),
    // Added in feature level 296.
    editable_by_user: z.optional(z.boolean()),
    // Added in feature level 397.
    use_for_user_matching: z.optional(z.boolean()),
});
export type ServerCustomProfileField = z.infer<typeof custom_profile_field_schema>;

const unread_ids_schema = z.array(z.number());

export const muted_users_schema = z.array(z.object({id: z.number(), timestamp: z.number()}));

// The one-time notices still to show the user, such as
// "visibility_policy_banner". Servers before feature level 233 send
// none.
export const onboarding_steps_schema = z.array(z.object({type: z.string(), name: z.string()}));

// A user's presence in the modern format: when one of their clients
// was last active, and last idle, in seconds since the epoch.
export const server_presence_schema = z.object({
    active_timestamp: z.optional(z.number()),
    idle_timestamp: z.optional(z.number()),
});
export type ServerPresence = z.infer<typeof server_presence_schema>;

// A user's status, or in an event, its changed fields. An empty
// emoji_name or status_text clears it.
export const server_user_status_schema = z.object({
    status_text: z.optional(z.string()),
    emoji_name: z.optional(z.string()),
    emoji_code: z.optional(z.string()),
    reaction_type: z.optional(reaction_type_schema),
});
export type ServerUserStatus = z.infer<typeof server_user_status_schema>;
export const realm_emoji_schema = z.object({
    id: z.string(),
    name: z.string(),
    source_url: z.string(),
    still_url: z.nullable(z.string()),
    deactivated: z.boolean(),
    // Null for emoji added before the server recorded authors.
    author_id: z.nullable(z.number()),
});

// With the linkifier_url_template capability. Patterns use the
// syntax of re2, which the server matches them with.
export const realm_linkifier_schema = z.object({
    id: z.number(),
    pattern: z.string(),
    url_template: z.string(),
    // From feature level 471: a text that the pattern matches.
    example_input: z.optional(z.nullable(z.string())),
    // From feature level 471: the linkifier syntax for a URL that
    // the URL template expands to, for pasted URLs.
    reverse_template: z.optional(z.nullable(z.string())),
    // From feature level 478: more URL templates for that.
    alternative_url_templates: z.optional(z.array(z.string())),
});

export const saved_snippet_schema = z.object({
    id: z.number(),
    title: z.string(),
    content: z.string(),
    date_created: z.number(),
});

const incoming_webhook_integration_schema = z.object({
    name: z.string(),
    display_name: z.string(),
    all_event_types: z.nullable(z.array(z.string())),
    // From feature level 403.
    url_options: z.optional(
        z.array(
            z.object({
                key: z.string(),
                label: z.string(),
                // Before feature level 485, validator.
                input_type: z.optional(z.string()),
                validator: z.optional(z.string()),
            }),
        ),
    ),
});

export const user_group_schema = z.object({
    id: z.number(),
    name: z.string(),
    description: z.string(),
    members: z.array(z.number()),
    direct_subgroup_ids: z.array(z.number()),
    is_system_group: z.boolean(),
    // Null for system groups, and groups from before the server
    // recorded them.
    creator_id: z.nullable(z.number()),
    date_created: z.nullable(z.number()),
    can_add_members_group: group_setting_value_schema,
    can_join_group: group_setting_value_schema,
    can_leave_group: group_setting_value_schema,
    can_manage_group: group_setting_value_schema,
    can_mention_group: group_setting_value_schema,
    can_remove_members_group: group_setting_value_schema,
    deactivated: z.boolean(),
});

export const channel_folder_schema = z.object({
    id: z.number(),
    name: z.string(),
    description: z.string(),
    rendered_description: z.string(),
    // From feature level 414; before, folders came in id order.
    order: z.optional(z.number()),
    is_archived: z.boolean(),
});
export type ServerChannelFolder = z.infer<typeof channel_folder_schema>;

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

const gif_rating_options_schema = z.record(z.string(), z.object({id: z.number()}));

export const register_response_schema = z.object({
    // null for spectators, who get no events: an organization with
    // web-public channels answers a signed-out browser with what
    // anyone may see.
    queue_id: z.nullable(z.string()),
    last_event_id: z.optional(z.number()),
    zulip_feature_level: z.number(),
    // From "realm".
    // When the server started, in seconds since the epoch.
    server_generation: z.number(),
    realm_name: z.string(),
    realm_icon_url: z.string(),
    // From feature level 257, below the client's minimum.
    realm_url: z.string(),
    // The external account sites that custom profile fields may link
    // to, by subtype, such as "github".
    realm_default_external_accounts: z.optional(
        z.record(z.string(), z.object({url_pattern: z.string()})),
    ),
    max_message_length: z.number(),
    max_topic_length: z.number(),
    max_file_upload_size_mib: z.number(),
    // From feature level 204, below the client's minimum.
    server_typing_started_wait_period_milliseconds: z.number(),
    server_typing_stopped_wait_period_milliseconds: z.number(),
    server_typing_started_expiry_period_milliseconds: z.number(),
    // From feature level 392; before, the deprecated
    // realm_mandatory_topics.
    realm_topics_policy: z.optional(z.enum(["allow_empty_topic", "disable_empty_topic"])),
    realm_mandatory_topics: z.optional(z.boolean()),
    realm_empty_topic_display_name: z.string(),
    realm_enable_guest_user_indicator: z.boolean(),
    server_supported_permission_settings: z.object({
        realm: group_permission_setting_configs_schema,
        stream: group_permission_setting_configs_schema,
        group: group_permission_setting_configs_schema,
    }),
    realm_waiting_period_threshold: z.number(),
    // From feature level 348.
    realm_enable_guest_user_dm_warning: z.optional(z.boolean()),
    realm_presence_disabled: z.boolean(),
    // Only for demo organizations, as a UNIX timestamp.
    demo_organization_scheduled_deletion_date: z.optional(z.number()),
    server_needs_upgrade: z.boolean(),
    server_presence_ping_interval_seconds: z.number(),
    server_presence_offline_threshold_seconds: z.number(),
    server_emoji_data_url: z.string(),
    realm_default_code_block_language: z.string(),
    realm_can_mention_many_users_group: group_setting_value_schema,
    realm_can_add_subscribers_group: group_setting_value_schema,
    realm_direct_message_permission_group: group_setting_value_schema,
    realm_direct_message_initiator_group: group_setting_value_schema,
    // Who may create channels of each kind. Web-public channels also
    // need the server and the organization to allow them.
    realm_can_create_public_channel_group: group_setting_value_schema,
    realm_can_create_private_channel_group: group_setting_value_schema,
    realm_can_create_web_public_channel_group: group_setting_value_schema,
    realm_can_invite_users_group: group_setting_value_schema,
    realm_create_multiuse_invite_group: group_setting_value_schema,
    // Who may manage every user group.
    realm_can_manage_all_groups: group_setting_value_schema,
    realm_enable_spectator_access: z.boolean(),
    server_web_public_streams_enabled: z.boolean(),
    // Limits in Unicode code points.
    max_stream_name_length: z.number(),
    max_stream_description_length: z.number(),
    stop_words: z.optional(z.array(z.string())),
    // From feature level 415, with reminder notes.
    max_reminder_note_length: z.optional(z.number()),
    // Who may edit, move and delete messages, and until when. A null
    // limit means no limit.
    realm_allow_message_editing: z.boolean(),
    realm_message_content_edit_limit_seconds: z.nullable(z.number()),
    realm_message_content_delete_limit_seconds: z.nullable(z.number()),
    realm_move_messages_within_stream_limit_seconds: z.nullable(z.number()),
    realm_move_messages_between_streams_limit_seconds: z.nullable(z.number()),
    realm_can_delete_any_message_group: group_setting_value_schema,
    realm_can_delete_own_message_group: group_setting_value_schema,
    // From "giphy", "tenor" and "klipy"; empty or missing for a
    // provider the server has no key for.
    giphy_api_key: z.optional(z.string()),
    tenor_api_key: z.optional(z.string()),
    klipy_api_key: z.optional(z.string()),
    // The highest rating of GIFs the organization allows, as an id of
    // gif_rating_policy_options. Before feature level 453, these were
    // realm_giphy_rating and gif_rating_options, and before 442,
    // giphy_rating_options.
    realm_gif_rating_policy: z.optional(z.number()),
    realm_giphy_rating: z.optional(z.number()),
    gif_rating_policy_options: z.optional(gif_rating_options_schema),
    gif_rating_options: z.optional(gif_rating_options_schema),
    giphy_rating_options: z.optional(gif_rating_options_schema),
    realm_can_move_messages_between_channels_group: group_setting_value_schema,
    realm_can_move_messages_between_topics_group: group_setting_value_schema,
    // From feature level 367; before, whoever could move messages
    // between topics could resolve topics.
    realm_can_resolve_topics_group: z.optional(group_setting_value_schema),
    // From feature level 358; before, the deprecated
    // realm_allow_edit_history.
    realm_message_edit_history_visibility_policy: z.optional(z.enum(["all", "moves", "none"])),
    realm_allow_edit_history: z.optional(z.boolean()),
    realm_enable_read_receipts: z.boolean(),
    // Who may create user groups.
    realm_can_create_groups: group_setting_value_schema,
    // Who may see every user.
    realm_can_access_all_users_group: group_setting_value_schema,
    // From feature level 416.
    realm_welcome_message_custom_text: z.optional(z.string()),
    // From "default_streams".
    realm_default_streams: z.array(z.number()),
    event_queue_longpoll_timeout_seconds: z.number(),
    // From "custom_profile_fields".
    custom_profile_fields: z.array(custom_profile_field_schema),
    // From "realm_user".
    user_id: z.number(),
    realm_users: z.array(server_user_schema),
    realm_non_active_users: z.array(server_user_schema),
    cross_realm_bots: z.array(server_user_schema),
    // From "subscription".
    subscriptions: z.array(server_subscription_schema),
    // From "channel_folders", from feature level 389.
    channel_folders: z.optional(z.array(channel_folder_schema)),
    // The channels the user can see but is not subscribed to: those
    // they left, then the others.
    unsubscribed: z.array(server_subscription_schema),
    never_subscribed: z.array(server_channel_schema),
    // From "message".
    max_message_id: z.number(),
    // From "scheduled_messages": those not sent yet.
    scheduled_messages: z.array(server_scheduled_message_schema),
    // From "reminders", from feature level 399: those not sent yet.
    reminders: z.optional(z.array(server_reminder_schema)),
    // From "starred_messages".
    starred_messages: z.array(z.number()),
    // From "user_settings", with the user_settings_object capability.
    user_settings: z.object({
        enter_sends: z.boolean(),
        twenty_four_hour_time: z.boolean(),
        presence_enabled: z.boolean(),
        fluid_layout_width: z.boolean(),
        // From feature level 105, below the client's minimum.
        send_private_typing_notifications: z.boolean(),
        send_stream_typing_notifications: z.boolean(),
        // From feature level 253, below the client's minimum.
        receives_typing_notifications: z.boolean(),
        emojiset: z.string(),
        starred_message_counts: z.boolean(),
        // "recent_topics", "inbox" or "all_messages"; see
        // convert_web_home_view.
        web_home_view: z.string(),
        // 1 automatic, 2 always, 3 never.
        demote_inactive_streams: z.number(),
        // From feature level 411.
        web_left_sidebar_show_channel_folders: z.optional(z.boolean()),
        // From feature level 398.
        web_left_sidebar_unreads_count_summary: z.optional(z.boolean()),
        translate_emoticons: z.boolean(),
        // From feature level 125, below the client's minimum.
        display_emoji_reaction_users: z.boolean(),
        web_escape_navigates_to_home_view: z.boolean(),
        // From feature level 526.
        web_right_click_opens_message_actions_menu: z.optional(z.boolean()),
        // Which messages notify, and how; see message_notifications.ts.
        enable_desktop_notifications: z.boolean(),
        enable_sounds: z.boolean(),
        enable_stream_desktop_notifications: z.boolean(),
        enable_stream_audible_notifications: z.boolean(),
        enable_stream_push_notifications: z.boolean(),
        enable_stream_email_notifications: z.boolean(),
        wildcard_mentions_notify: z.boolean(),
        // From feature level 189, below the client's minimum.
        enable_followed_topic_desktop_notifications: z.boolean(),
        enable_followed_topic_audible_notifications: z.boolean(),
        enable_followed_topic_wildcard_mentions_notify: z.boolean(),
        pm_content_in_desktop_notifications: z.boolean(),
        notification_sound: z.string(),
        enable_drafts_synchronization: z.boolean(),
        web_mark_read_on_scroll_policy: z.number(),
        web_stream_unreads_count_display_policy: z.number(),
        desktop_icon_count_display: z.number(),
        // 1 compact, 2 with status, 3 with avatar.
        user_list_style: z.number(),
        // From feature level 269, below the client's minimum. 1 top
        // topic, 2 channel feed, 3 list of topics, 4 top unread topic.
        web_channel_default_view: z.number(),
        web_navigate_to_sent_message: z.boolean(),
        // A language code, such as "de" or "zh-hans".
        default_language: z.string(),
    }),
    // From "drafts": the newest drafts, at most 1000, or none when
    // enable_drafts_synchronization is off.
    drafts: z.array(server_draft_schema),
    // From "message" with "update_message_flags".
    unread_msgs: unread_msgs_schema,
    // From "presence", in the modern format, by user id.
    presences: z.record(z.string(), server_presence_schema),
    server_timestamp: z.number(),
    // Left out for spectators.
    presence_last_update_id: z.optional(z.number()),
    // From "user_status", by user id; users without a status are
    // missing.
    user_status: z.record(z.string(), server_user_status_schema),
    // From "muted_users".
    muted_users: muted_users_schema,
    // From "onboarding_steps".
    onboarding_steps: z.optional(onboarding_steps_schema),
    // null where the server has no video.
    navigation_tour_video_url: z.optional(z.nullable(z.string())),
    // From "user_topic": only topics with a visibility policy.
    user_topics: z.array(server_user_topic_schema),
    // From "realm_emoji", by id.
    realm_emoji: z.record(z.string(), realm_emoji_schema),
    // From "realm_linkifiers".
    realm_linkifiers: z.array(realm_linkifier_schema),
    // From "saved_snippets".
    saved_snippets: z.array(saved_snippet_schema),
    // From "navigation_views", from feature level 390.
    navigation_views: z.optional(z.array(navigation_view_schema)),
    // From "realm_incoming_webhook_bots".
    realm_incoming_webhook_bots: z.array(incoming_webhook_integration_schema),
    // From "realm_user_groups", with the include_deactivated_groups
    // capability.
    realm_user_groups: z.array(user_group_schema),
    // From "recent_private_conversations": the other participants of
    // each conversation.
    recent_private_conversations: z.array(
        z.object({user_ids: z.array(z.number()), max_message_id: z.number()}),
    ),
});
export type RegisterResponse = z.infer<typeof register_response_schema> & {
    // The whole response, unvalidated, for the settings overlay, which
    // reads many fields the rest of the client does not. Its readers
    // validate each field they use; see src/settings/settings_data.ts.
    raw: Record<string, unknown>;
};

export function parse_register_response(response: Record<string, unknown>): RegisterResponse {
    return {...z.parse(register_response_schema, response), raw: response};
}

// Rejects with an UnsupportedServerError for a server older than
// min_zulip_feature_level, whose response may not match the schema.
export async function register(account: Account, signal?: AbortSignal): Promise<RegisterResponse> {
    const response = await api_request({
        account,
        method: "POST",
        path: "/register",
        params: {
            apply_markdown: true,
            client_gravatar: false,
            include_subscribers: "false",
            // Presence in the modern format, keyed by user id.
            slim_presence: true,
            // As the web app, so that users seen in the last year
            // are in the user list.
            presence_history_limit_days: 365,
            fetch_event_types,
            event_types,
            client_capabilities,
        },
        schema: z.looseObject({
            queue_id: z.nullable(z.string()),
            zulip_feature_level: z.number(),
        }),
        ...(signal !== undefined && {signal}),
    });
    if (response.zulip_feature_level < min_zulip_feature_level) {
        throw new UnsupportedServerError(response.zulip_feature_level, response.queue_id);
    }
    return parse_register_response(response);
}
