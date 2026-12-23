// The state of an app with a few users and channels. Values look like the dev server's test
// data, so screenshots and tests read the same.

import {default_page_params} from "../../src/api/server_page.ts";
import type {AppState, NarrowMessages} from "../../src/state/types.ts";
import {count_unread_topics} from "../../src/state/unread.ts";

import register_payload from "./dev_server/register.json";
import {make_channel} from "./example_channel.ts";
import {make_system_group} from "./example_group.ts";
import {make_user} from "./example_user.ts";

// The unread counts follow fields.unread_message_ids,
// unread_channel_messages and unread_direct_messages, unless fields
// gives them.
export function make_app_state(fields: Partial<AppState> = {}): AppState {
    const state: Omit<
        AppState,
        | "unread_direct_message_count"
        | "unread_topic_counts"
        | "unread_direct_messages"
        | "unread_direct_message_counts"
        | "unread_mention_ids"
        | "unread_mention_count"
        | "starred_message_ids"
        | "starred_message_count"
    > &
        Partial<AppState> = {
        settings_data: {},
        realm: {
            realm_name: "Zulip Dev",
            realm_icon_url: "/static/images/logo/zulip-icon-square.svg",
            realm_url: "http://localhost:9991",
            realm_default_external_accounts: {github: "https://github.com/%(username)s"},
            zulip_feature_level: 527,
            server_supported_permission_settings:
                register_payload.server_supported_permission_settings,
            max_message_length: 10_000,
            max_topic_length: 60,
            max_file_upload_size_mib: 25,
            server_typing_started_wait_period_milliseconds: 10_000,
            server_typing_stopped_wait_period_milliseconds: 5000,
            server_typing_started_expiry_period_milliseconds: 15_000,
            realm_topics_policy: "allow_empty_topic",
            realm_empty_topic_display_name: "general chat",
            realm_enable_guest_user_indicator: true,
            realm_waiting_period_threshold: 0,
            realm_enable_guest_user_dm_warning: true,
            realm_presence_disabled: false,
            demo_organization_scheduled_deletion_date: undefined,
            server_needs_upgrade: false,
            server_presence_ping_interval_seconds: 60,
            server_presence_offline_threshold_seconds: 140,
            server_emoji_data_url: "/static/generated/emoji/emoji_api.json",
            realm_default_code_block_language: "",
            realm_can_mention_many_users_group: 11,
            realm_can_add_subscribers_group: 15,
            realm_direct_message_permission_group: 15,
            realm_direct_message_initiator_group: 15,
            realm_can_create_public_channel_group: 14,
            realm_can_create_private_channel_group: 14,
            realm_can_create_web_public_channel_group: 11,
            realm_can_invite_users_group: 14,
            realm_create_multiuse_invite_group: 11,
            realm_can_manage_all_groups: 10,
            realm_enable_spectator_access: true,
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
            gif_provider: undefined,
            realm_gif_rating_policy: 2,
            gif_rating_policy_options: {disabled: 0, g: 1, pg: 2, "pg-13": 3, r: 4},
        },
        current_user_id: 11,
        custom_profile_fields: [],
        users: {
            8: make_user({user_id: 8, full_name: "King Hamlet", email: "hamlet@zulip.com"}),
            11: make_user({user_id: 11, full_name: "Iago", email: "iago@zulip.com"}),
            12: make_user({user_id: 12, full_name: "Othello, the Moor of Venice"}),
        },
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark", color: "#76ce90"}),
            10: make_channel({stream_id: 10, name: "Verona", color: "#c2726a"}),
        },
        channel_folders: {},
        unsubscribed_channels: {},
        archived_channels: {},
        channel_ids_by_old_name: {},
        channel_subscribers: {},
        user_subscriptions: {},
        topics: {
            9: [{topic: "lunch", max_message_id: 3}],
            10: [],
        },
        fetched_topics: {},
        topics_of_deleted_messages: {},
        moves_of_unloaded_messages: [],
        messages: {},
        narrows: {},
        held_from_id: null,
        unread_message_ids: {},
        unread_channel_messages: {},
        scheduled_messages: {},
        reminders: {},
        url_embed_preview: undefined,
        user_settings: {
            enter_sends: false,
            twenty_four_hour_time: false,
            presence_enabled: true,
            fluid_layout_width: false,
            send_private_typing_notifications: true,
            send_stream_typing_notifications: true,
            receives_typing_notifications: true,
            emojiset: "google",
            starred_message_counts: true,
            web_home_view: "inbox",
            demote_inactive_streams: "automatic",
            web_left_sidebar_show_channel_folders: true,
            web_left_sidebar_unreads_count_summary: true,
            translate_emoticons: false,
            display_emoji_reaction_users: true,
            web_escape_navigates_to_home_view: true,
            web_right_click_opens_message_actions_menu: false,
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
            pm_content_in_desktop_notifications: true,
            notification_sound: "zulip",
            enable_drafts_synchronization: true,
            web_navigate_to_sent_message: true,
            web_mark_read_on_scroll_policy: "always",
            web_stream_unreads_count_display_policy: "unmuted_channels",
            desktop_icon_count_display: "all_messages",
            user_list_style: "with_avatar",
            web_channel_default_view: "top_topic",
            default_language: "en",
        },
        user_topics: {},
        presences: {},
        presence_last_update_id: -1,
        has_all_presences: false,
        user_status_texts: {},
        user_status_emoji: {},
        muted_user_ids: {},
        one_time_notices: {},
        navigation_tour_video_url: null,
        realm_emoji: {},
        realm_linkifiers: [],
        saved_snippets: {},
        navigation_views: {},
        incoming_webhook_integrations: [],
        user_groups: {
            ...make_system_group("everyone", {members: [8, 11, 12]}),
        },
        recent_dm_conversations: {},
        local_echo_ids: [],
        recent_view_history: {
            status: "not_loaded",
            oldest_message_id: undefined,
            found_oldest: false,
        },
        typing_user_ids: {},
        old_unreads_missing: false,
        is_spectator: false,
        page_params: default_page_params,
        ...fields,
    };
    const unread_direct_messages = state.unread_direct_messages ?? {};
    const unread_direct_message_counts: AppState["unread_direct_message_counts"] = {};
    for (const conversation of Object.values(unread_direct_messages)) {
        unread_direct_message_counts[conversation] =
            (unread_direct_message_counts[conversation] ?? 0) + 1;
    }
    const unread_mention_ids = state.unread_mention_ids ?? {};
    const starred_message_ids = state.starred_message_ids ?? {};
    return {
        ...state,
        starred_message_ids,
        starred_message_count:
            state.starred_message_count ?? Object.keys(starred_message_ids).length,
        unread_mention_ids,
        unread_mention_count: state.unread_mention_count ?? Object.keys(unread_mention_ids).length,
        unread_direct_messages,
        unread_direct_message_counts:
            state.unread_direct_message_counts ?? unread_direct_message_counts,
        unread_topic_counts:
            state.unread_topic_counts ?? count_unread_topics(state.unread_channel_messages),
        unread_direct_message_count:
            state.unread_direct_message_count ??
            Object.keys(state.unread_message_ids).filter(
                (message_id) => state.unread_channel_messages[Number(message_id)] === undefined,
            ).length,
    };
}

// A narrow that has loaded without any messages.
export function make_empty_narrow(): NarrowMessages {
    return {
        message_ids: [],
        found_oldest: true,
        found_newest: true,
        loading: false,
        failed: false,
    };
}
