// Server payloads shaped like the examples in zulip/zulip's
// zerver/openapi/zulip.yaml, including fields the client ignores,
// so tests check that unknown fields do not fail validation.

import {vi} from "vitest";

export type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

export function server_stream_message(
    fields: Record<string, unknown> & {id: number},
): Record<string, unknown> {
    return {
        sender_id: 8,
        content: "<p>Hello</p>",
        recipient_id: 23,
        timestamp: 1_764_500_000,
        client: "website",
        subject: "lunch",
        topic_links: [],
        is_me_message: false,
        reactions: [],
        submessages: [],
        sender_full_name: "King Hamlet",
        sender_email: "hamlet@zulip.com",
        sender_realm_str: "zulip",
        display_recipient: "Denmark",
        type: "stream",
        stream_id: 9,
        avatar_url: "/avatar/8",
        content_type: "text/html",
        ...fields,
    };
}

export function server_private_message(
    fields: Record<string, unknown> & {id: number},
): Record<string, unknown> {
    return {
        sender_id: 8,
        content: "<p>Hi</p>",
        recipient_id: 30,
        timestamp: 1_764_500_000,
        client: "website",
        subject: "",
        topic_links: [],
        is_me_message: false,
        reactions: [],
        submessages: [],
        sender_full_name: "King Hamlet",
        sender_email: "hamlet@zulip.com",
        sender_realm_str: "zulip",
        display_recipient: [
            {id: 11, email: "iago@zulip.com", full_name: "Iago", is_mirror_dummy: false},
            {id: 8, email: "hamlet@zulip.com", full_name: "King Hamlet", is_mirror_dummy: false},
        ],
        type: "private",
        avatar_url: "/avatar/8",
        content_type: "text/html",
        ...fields,
    };
}

export function server_subscription(
    stream_id: number,
    name: string,
    color: string,
): Record<string, unknown> {
    return {
        name,
        stream_id,
        is_archived: false,
        creator_id: null,
        description: "",
        rendered_description: "",
        invite_only: false,
        is_web_public: false,
        stream_post_policy: 1,
        history_public_to_subscribers: true,
        first_message_id: 1,
        folder_id: null,
        is_recently_active: true,
        message_retention_days: null,
        is_announcement_only: false,
        color,
        is_muted: false,
        pin_to_top: false,
        topics_policy: "inherit",
        default_code_block_language: "",
        can_administer_channel_group: 9,
        can_move_messages_out_of_channel_group: 9,
        can_move_messages_within_channel_group: 9,
        can_delete_any_message_group: 9,
        can_delete_own_message_group: 9,
        can_resolve_topics_group: 9,
        can_send_message_group: 15,
        date_created: 1_764_000_000,
        audible_notifications: null,
        desktop_notifications: null,
        email_notifications: null,
        push_notifications: null,
        wildcard_mentions_notify: null,
        in_home_view: true,
        stream_weekly_traffic: null,
        subscriber_count: 10,
        can_add_subscribers_group: 9,
        can_remove_subscribers_group: 11,
        can_subscribe_group: 9,
    };
}

export function server_user(
    user_id: number,
    full_name: string,
    email: string,
): Record<string, unknown> {
    return {
        email,
        user_id,
        avatar_version: 1,
        is_admin: false,
        is_owner: false,
        is_guest: false,
        role: 400,
        is_bot: false,
        full_name,
        timezone: "",
        is_active: true,
        date_joined: "2026-01-01T00:00:00+00:00",
        avatar_url: `/avatar/${user_id}`,
        delivery_email: null,
        profile_data: {},
    };
}

export function register_payload(fields: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        result: "success",
        msg: "",
        queue_id: "1764500000:1",
        last_event_id: -1,
        zulip_feature_level: 527,
        server_generation: 1700000000,
        idle_queue_timeout_secs: 600,
        realm_name: "Zulip Dev",
        realm_icon_url: "/static/images/logo/zulip-icon-square.svg",
        realm_url: "http://localhost:9991",
        realm_icon_source: "G",
        max_message_length: 10_000,
        max_topic_length: 60,
        max_file_upload_size_mib: 25,
        server_typing_started_wait_period_milliseconds: 10_000,
        server_typing_stopped_wait_period_milliseconds: 5000,
        server_typing_started_expiry_period_milliseconds: 15_000,
        realm_topics_policy: "allow_empty_topic",
        realm_mandatory_topics: false,
        event_queue_longpoll_timeout_seconds: 90,
        realm_empty_topic_display_name: "general chat",
        realm_enable_guest_user_indicator: true,
        realm_waiting_period_threshold: 0,
        realm_enable_guest_user_dm_warning: true,
        realm_presence_disabled: false,
        server_supported_permission_settings: {realm: {}, stream: {}, group: {}},
        server_needs_upgrade: false,
        server_presence_ping_interval_seconds: 60,
        server_presence_offline_threshold_seconds: 140,
        server_emoji_data_url: "http://localhost:9991/static/generated/emoji/emoji_api.json",
        realm_default_code_block_language: "",
        realm_can_mention_many_users_group: 11,
        realm_can_add_subscribers_group: 15,
        realm_direct_message_permission_group: 15,
        realm_direct_message_initiator_group: {direct_members: [8], direct_subgroups: [15]},
        realm_can_create_public_channel_group: 15,
        realm_can_create_private_channel_group: 15,
        realm_can_create_web_public_channel_group: 11,
        realm_can_invite_users_group: 14,
        realm_create_multiuse_invite_group: 11,
        realm_can_manage_all_groups: 10,
        realm_enable_spectator_access: false,
        server_web_public_streams_enabled: true,
        max_stream_name_length: 60,
        max_stream_description_length: 1024,
        stop_words: ["a", "the"],
        max_reminder_note_length: 1000,
        realm_allow_message_editing: true,
        realm_message_content_edit_limit_seconds: 600,
        realm_message_content_delete_limit_seconds: null,
        realm_move_messages_within_stream_limit_seconds: 604_800,
        realm_move_messages_between_streams_limit_seconds: 604_800,
        realm_can_delete_any_message_group: 11,
        realm_can_delete_own_message_group: 15,
        realm_can_move_messages_between_channels_group: 14,
        realm_can_move_messages_between_topics_group: 15,
        realm_can_resolve_topics_group: 15,
        realm_message_edit_history_visibility_policy: "all",
        realm_enable_read_receipts: true,
        realm_can_create_groups: 14,
        realm_can_access_all_users_group: 15,
        realm_welcome_message_custom_text: "",
        realm_default_streams: [],
        tenor_api_key: "",
        giphy_api_key: "giphy-key",
        realm_gif_rating_policy: 2,
        gif_rating_policy_options: {
            disabled: {name: "Disabled", id: 0},
            g: {name: "Allow GIFs rated G (General audience)", id: 1},
            pg: {name: "Allow GIFs rated PG (Parental guidance)", id: 2},
        },
        realm_emoji: {
            "1": {
                id: "1",
                name: "green_tick",
                source_url: "/user_avatars/2/emoji/images/1.png",
                still_url: null,
                deactivated: false,
                author_id: 11,
            },
        },
        realm_linkifiers: [
            {
                pattern: "#D(?P<id>[0-9]{2,8})",
                url_template: "https://github.com/zulip/zulip-desktop/pull/{id}",
                id: 1,
                example_input: null,
                reverse_template: null,
                alternative_url_templates: [],
            },
        ],
        saved_snippets: [
            {id: 3, title: "Welcome", content: "Welcome to the team!", date_created: 1_764_000_000},
        ],
        realm_incoming_webhook_bots: [
            {
                name: "github",
                display_name: "GitHub",
                all_event_types: ["push", "pull_request"],
                config_options: [],
                url_options: [{key: "branches", label: "Branches", input_type: "text"}],
            },
            {
                name: "sentry",
                display_name: "Sentry",
                all_event_types: null,
                config_options: [],
                url_options: [{key: "ignore_private", label: "Ignore", validator: "checkbox"}],
            },
        ],
        realm_user_groups: [
            {
                id: 15,
                name: "role:members",
                creator_id: null,
                date_created: null,
                description: "Members of this organization",
                members: [8, 11, 12],
                direct_subgroup_ids: [],
                is_system_group: true,
                can_add_members_group: 9,
                can_join_group: 9,
                can_leave_group: 9,
                can_manage_group: 9,
                can_mention_group: 9,
                can_remove_members_group: 9,
                deactivated: false,
            },
        ],
        recent_private_conversations: [
            {user_ids: [8], max_message_id: 35},
            {user_ids: [12, 8], max_message_id: 20},
            {user_ids: [], max_message_id: 5},
        ],
        user_id: 11,
        email: "iago@zulip.com",
        full_name: "Iago",
        custom_profile_fields: [
            {
                id: 2,
                type: 3,
                order: 2,
                name: "Favorite editor",
                hint: "",
                field_data: JSON.stringify({emacs: {text: "Emacs", order: "1"}}),
                display_in_profile_summary: true,
                required: false,
                editable_by_user: true,
            },
            {
                id: 1,
                type: 1,
                order: 1,
                name: "Phone number",
                hint: "",
                field_data: "",
                required: false,
                editable_by_user: true,
            },
        ],
        realm_users: [
            {
                ...server_user(8, "King Hamlet", "hamlet@zulip.com"),
                timezone: "Europe/Copenhagen",
                profile_data: {"1": {value: "+1-555-0100", rendered_value: "<p>+1-555-0100</p>"}},
            },
            server_user(11, "Iago", "iago@zulip.com"),
            server_user(12, "Othello, the Moor of Venice", "othello@zulip.com"),
        ],
        realm_non_active_users: [server_user(20, "Former user", "former@zulip.com")],
        cross_realm_bots: [
            {
                ...server_user(1, "Notification Bot", "notification-bot@zulip.com"),
                is_bot: true,
                is_system_bot: true,
            },
        ],
        subscriptions: [
            server_subscription(9, "Denmark", "#76ce90"),
            server_subscription(10, "Verona", "#c2726a"),
        ],
        never_subscribed: [],
        unsubscribed: [],
        max_message_id: 40,
        user_settings: {
            twenty_four_hour_time: true,
            enter_sends: false,
            presence_enabled: true,
            fluid_layout_width: true,
            send_private_typing_notifications: true,
            send_stream_typing_notifications: false,
            receives_typing_notifications: true,
            default_language: "en",
            emojiset: "google",
            starred_message_counts: true,
            web_home_view: "inbox",
            demote_inactive_streams: 1,
            web_left_sidebar_show_channel_folders: true,
            web_left_sidebar_unreads_count_summary: true,
            translate_emoticons: false,
            display_emoji_reaction_users: true,
            web_escape_navigates_to_home_view: true,
            enable_desktop_notifications: true,
            enable_sounds: true,
            enable_stream_desktop_notifications: false,
            enable_stream_audible_notifications: false,
            enable_stream_push_notifications: false,
            enable_stream_email_notifications: false,
            wildcard_mentions_notify: true,
            enable_followed_topic_desktop_notifications: true,
            enable_followed_topic_audible_notifications: true,
            enable_followed_topic_wildcard_mentions_notify: true,
            pm_content_in_desktop_notifications: false,
            notification_sound: "ding",
            enable_drafts_synchronization: true,
            web_navigate_to_sent_message: true,
            web_mark_read_on_scroll_policy: 1,
            web_stream_unreads_count_display_policy: 2,
            desktop_icon_count_display: 1,
            user_list_style: 3,
            web_channel_default_view: 1,
        },
        starred_messages: [30, 33],
        drafts: [],
        scheduled_messages: [],
        reminders: [],
        unread_msgs: {
            count: 5,
            pms: [{other_user_id: 8, sender_id: 8, unread_message_ids: [31, 35]}],
            streams: [
                {stream_id: 9, topic: "lunch", unread_message_ids: [30]},
                {stream_id: 9, topic: "dinner", unread_message_ids: [33, 34]},
            ],
            huddles: [{user_ids_string: "8,11,12", unread_message_ids: [36]}],
            mentions: [34],
            old_unreads_missing: false,
        },
        presences: {
            "8": {active_timestamp: 1_764_499_990, idle_timestamp: 1_764_499_990},
            "12": {active_timestamp: 1_764_490_000, idle_timestamp: 1_764_499_900},
        },
        server_timestamp: 1_764_500_000,
        user_status: {
            "8": {
                status_text: "In a meeting",
                emoji_name: "calendar",
                emoji_code: "1f4c6",
                reaction_type: "unicode_emoji",
            },
            "12": {away: true},
        },
        presence_last_update_id: 42,
        muted_users: [{id: 12, timestamp: 1_764_000_000}],
        onboarding_steps: [{type: "one_time_notice", name: "visibility_policy_banner"}],
        user_topics: [
            {stream_id: 9, topic_name: "Dinner", last_updated: 1_764_000_000, visibility_policy: 1},
            {stream_id: 10, topic_name: "plays", last_updated: 1_764_000_000, visibility_policy: 3},
        ],
        ...fields,
    };
}

// Stubs fetch with responses taken in order; each is a status and a
// JSON body, or an error to throw.
export function stub_fetch_sequence(responses: ([number, unknown] | Error)[]): FetchMock {
    const queue = [...responses];
    const fetch_mock = vi.fn<typeof fetch>(async () => {
        await Promise.resolve();
        const next = queue.shift();
        if (next === undefined) {
            throw new Error("Unexpected fetch");
        }
        if (next instanceof Error) {
            throw next;
        }
        return Response.json(next[1], {status: next[0]});
    });
    vi.stubGlobal("fetch", fetch_mock);
    return fetch_mock;
}

export function success(fields: Record<string, unknown> = {}): [number, unknown] {
    return [200, {result: "success", msg: "", ...fields}];
}

export type RecordedRequest = {method: string; path: string; params: Record<string, string>};

// The method, path and decoded parameters of each request. A file
// shows as its name.
export function requests_of(fetch_mock: FetchMock): RecordedRequest[] {
    return fetch_mock.mock.calls.map(([input, init]) => {
        if (typeof input !== "string") {
            throw new TypeError("Expected a URL string");
        }
        const url = new URL(input, "http://zulip.test");
        const body = init?.body;
        const params =
            body instanceof URLSearchParams || body instanceof FormData ? body : url.searchParams;
        return {
            method: init?.method ?? "GET",
            path: url.pathname.replace(/^\/json/, ""),
            params: Object.fromEntries(
                [...params].map(([name, value]) => [
                    name,
                    typeof value === "string" ? value : value.name,
                ]),
            ),
        };
    });
}
