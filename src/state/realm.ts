// The organization's settings and the server's limits that the client
// uses, as the API sends them.

import * as z from "zod/mini";

import {
    group_permission_setting_configs_schema,
    group_setting_value_schema,
} from "../api/register.ts";

import type {GifProvider} from "./types.ts";

const realm_schema = z.object({
    realm_name: z.string(),
    realm_icon_url: z.string(),
    // The organization's URL, such as "https://chat.zulip.org".
    realm_url: z.string(),
    // The URL patterns of the external account sites, by subtype,
    // such as "https://github.com/%(username)s" for "github". An
    // empty pattern links nowhere.
    realm_default_external_accounts: z.pipe(
        z._default(z.record(z.string(), z.object({url_pattern: z.string()})), {}),
        z.transform((accounts) =>
            Object.fromEntries(
                Object.entries(accounts).map(([subtype, {url_pattern}]) => [subtype, url_pattern]),
            ),
        ),
    ),
    zulip_feature_level: z.number(),
    // Limits in Unicode code points.
    max_message_length: z.number(),
    max_topic_length: z.number(),
    // The largest file the user may upload, in MiB; 0 when uploads
    // are off.
    max_file_upload_size_mib: z.number(),
    // How often to repeat a "start" typing notification, and how
    // long after the last keystroke to send "stop".
    server_typing_started_wait_period_milliseconds: z.number(),
    server_typing_stopped_wait_period_milliseconds: z.number(),
    // How long another user shows as typing after their last "start"
    // notification, unless a "stop" comes first.
    server_typing_started_expiry_period_milliseconds: z.number(),
    // Whether channel messages may go to the empty "general chat"
    // topic.
    realm_topics_policy: z.enum(["allow_empty_topic", "disable_empty_topic"]),
    // How to show the empty topic, such as "general chat". Topics
    // in the state are "" for it.
    realm_empty_topic_display_name: z.string(),
    // What each group setting of the organization, of a channel and of
    // a group may be set to, by the setting's name.
    server_supported_permission_settings: z.object({
        realm: group_permission_setting_configs_schema,
        stream: group_permission_setting_configs_schema,
        group: group_permission_setting_configs_schema,
    }),
    // Whether to mark guests with "(guest)" after their names.
    realm_enable_guest_user_indicator: z.boolean(),
    // How many days after joining members become full members; with
    // 0, the two are the same.
    realm_waiting_period_threshold: z.number(),
    // Whether to warn the user when they compose a direct message to
    // a guest.
    realm_enable_guest_user_dm_warning: z.boolean(),
    // Whether the organization turned off presence, and with it the
    // user list.
    realm_presence_disabled: z.boolean(),
    // When a demo organization will be deleted, in seconds since the
    // epoch; undefined for other organizations. Converting one to a
    // permanent organization sends null.
    demo_organization_scheduled_deletion_date: z.pipe(
        z.optional(z.nullable(z.number())),
        z.transform((date) => date ?? undefined),
    ),
    // Whether the server is old enough that the web app nags the user
    // to upgrade it.
    server_needs_upgrade: z.boolean(),
    // How often to report the user's presence and fetch others'.
    server_presence_ping_interval_seconds: z.number(),
    // How long since a user's last report they show as offline.
    server_presence_offline_threshold_seconds: z.number(),
    // A JSON file with the names of the Unicode emoji the server
    // knows; see emoji_data.ts.
    server_emoji_data_url: z.string(),
    // The language of a code block that names none, or "" for none.
    realm_default_code_block_language: z.string(),
    // Who may use wildcard mentions in large channels and topics.
    realm_can_mention_many_users_group: group_setting_value_schema,
    // Who may subscribe other users to the channels they can access,
    // in addition to whom each channel's settings allow.
    realm_can_add_subscribers_group: group_setting_value_schema,
    // Who may send direct messages, and who may start a direct
    // message conversation; see dm_permission.ts.
    realm_direct_message_permission_group: group_setting_value_schema,
    realm_direct_message_initiator_group: group_setting_value_schema,
    // Who may create channels of each kind. Web-public channels also
    // need server_web_public_streams_enabled and
    // realm_enable_spectator_access.
    realm_can_create_public_channel_group: group_setting_value_schema,
    realm_can_create_private_channel_group: group_setting_value_schema,
    realm_can_create_web_public_channel_group: group_setting_value_schema,
    // Who may invite new users by email, and who may create
    // reusable invitation links.
    realm_can_invite_users_group: group_setting_value_schema,
    realm_create_multiuse_invite_group: group_setting_value_schema,
    // Who may manage every user group.
    realm_can_manage_all_groups: group_setting_value_schema,
    realm_enable_spectator_access: z.boolean(),
    server_web_public_streams_enabled: z.boolean(),
    // Limits in Unicode code points.
    max_stream_name_length: z.number(),
    max_stream_description_length: z.number(),
    // The words the server's full-text search leaves out.
    stop_words: z._default(z.array(z.string()), []),
    // The longest reminder note; undefined before feature level 415,
    // which added notes.
    max_reminder_note_length: z.optional(z.number()),
    // Who may edit, move and delete messages, and for how long after
    // sending, in seconds; null means no limit. See
    // message_permissions.ts.
    realm_allow_message_editing: z.boolean(),
    realm_message_content_edit_limit_seconds: z.nullable(z.number()),
    realm_message_content_delete_limit_seconds: z.nullable(z.number()),
    realm_move_messages_within_stream_limit_seconds: z.nullable(z.number()),
    realm_move_messages_between_streams_limit_seconds: z.nullable(z.number()),
    realm_can_delete_any_message_group: group_setting_value_schema,
    realm_can_delete_own_message_group: group_setting_value_schema,
    realm_can_move_messages_between_channels_group: group_setting_value_schema,
    realm_can_move_messages_between_topics_group: group_setting_value_schema,
    // Who may resolve topics.
    realm_can_resolve_topics_group: group_setting_value_schema,
    // Which edit history users may see: all of it, only moves, or
    // none.
    realm_message_edit_history_visibility_policy: z.enum(["all", "moves", "none"]),
    // Whether users may see who has read a message.
    realm_enable_read_receipts: z.boolean(),
    // Who may create user groups.
    realm_can_create_groups: group_setting_value_schema,
    // Who may see every user; guests may not, unless it is
    // role:everyone.
    realm_can_access_all_users_group: group_setting_value_schema,
    // The Welcome Bot's message to new users, or "" for its default.
    // From feature level 416.
    realm_welcome_message_custom_text: z._default(z.string(), ""),
    // The channels new users join by default.
    realm_default_streams: z.array(z.number()),
    // The highest rating of GIFs the organization allows, as an id of
    // gif_rating_policy_options, whose keys are the ratings, such as
    // "pg-13", and "disabled".
    realm_gif_rating_policy: z._default(z.number(), 0),
    gif_rating_policy_options: z.pipe(
        z._default(z.record(z.string(), z.object({id: z.number()})), {}),
        z.transform((options) =>
            Object.fromEntries(Object.entries(options).map(([rating, {id}]) => [rating, id])),
        ),
    ),
});

export type Realm = z.infer<typeof realm_schema> & {
    // The GIF provider the server has an API key for, in the web
    // app's order of preference: Tenor, KLIPY, then GIPHY. The
    // provider changes only with a server restart.
    gif_provider: GifProvider | undefined;
};

// Empty or missing for a provider the server has no key for.
const gif_api_keys_schema = z.object({
    tenor_api_key: z.optional(z.string()),
    klipy_api_key: z.optional(z.string()),
    giphy_api_key: z.optional(z.string()),
});

function read_gif_provider(register_response: Record<string, unknown>): GifProvider | undefined {
    const {tenor_api_key, klipy_api_key, giphy_api_key} = z.parse(
        gif_api_keys_schema,
        register_response,
    );
    const providers: [GifProvider["name"], string | undefined][] = [
        ["tenor", tenor_api_key],
        ["klipy", klipy_api_key],
        ["giphy", giphy_api_key],
    ];
    for (const [name, api_key] of providers) {
        if (api_key !== undefined && api_key !== "") {
            return {name, api_key};
        }
    }
    return undefined;
}

export function parse_realm(register_response: Record<string, unknown>): Realm {
    return {
        ...z.parse(realm_schema, {
            ...register_response,
            // Before feature level 392, a boolean.
            realm_topics_policy:
                register_response["realm_topics_policy"] ??
                (register_response["realm_mandatory_topics"] === true
                    ? "disable_empty_topic"
                    : "allow_empty_topic"),
            // The names before feature level 453, and for the options
            // also before 442.
            realm_gif_rating_policy:
                register_response["realm_gif_rating_policy"] ??
                register_response["realm_giphy_rating"],
            gif_rating_policy_options:
                register_response["gif_rating_policy_options"] ??
                register_response["gif_rating_options"] ??
                register_response["giphy_rating_options"],
        }),
        gif_provider: read_gif_provider(register_response),
    };
}

// The new value of a setting, by its name in a realm event, which has
// no "realm_" prefix; empty for a setting that the client does not
// use, or a value of the wrong type.
export function parse_realm_setting(property: string, value: unknown): Partial<Realm> {
    const schemas: Record<string, z.ZodMiniType> = realm_schema.shape;
    // Before feature level 453, gif_rating_policy was giphy_rating.
    const realm_name = `realm_${property === "giphy_rating" ? "gif_rating_policy" : property}`;
    // Limits and dates have no prefix in the register response either.
    const name = schemas[realm_name] === undefined ? property : realm_name;
    const parsed = schemas[name]?.safeParse(value);
    return parsed?.success === true ? {[name]: parsed.data} : {};
}
