// Builders for test state. Values look like the dev server's test
// data, so screenshots and tests read the same.

import {default_page_params} from "../../src/api/server_page.ts";
import type {
    AppActions,
    AppState,
    Channel,
    ChannelInfo,
    ChannelMessage,
    DirectMessage,
    NarrowMessages,
    Reminder,
    ScheduledMessage,
    User,
    UserGroup,
} from "../../src/state/types.ts";
import {count_unread_topics} from "../../src/state/unread.ts";

import register_payload from "./dev_server/register.json";

export function make_user(fields: Partial<User> & {user_id: number}): User {
    return {
        full_name: `User ${fields.user_id}`,
        email: `user${fields.user_id}@zulip.com`,
        avatar_url: null,
        avatar_version: 1,
        is_bot: false,
        is_active: true,
        is_guest: false,
        role: 400,
        delivery_email: null,
        bot_type: null,
        bot_owner_id: null,
        timezone: "",
        profile_data: {},
        date_joined: "",
        is_system_bot: false,
        is_imported_stub: false,
        is_deleted: false,
        ...fields,
    };
}

// The dev server's system groups: role:nobody is 9, role:owners 10,
// role:administrators 11, role:moderators 12, role:fullmembers 13,
// role:members 14 and role:everyone 15. Tests that check
// permissions add the groups they need to user_groups.
export const nobody_group = 9;
const everyone_group = 15;

// A channel the user is not subscribed to. Its permission groups
// are 9, role:nobody on the development server, so that only the
// channel's privacy decides who may subscribe. As on the server,
// everyone, 15, may post and start topics.
export function make_channel_info(fields: Partial<ChannelInfo> & {stream_id: number}): ChannelInfo {
    return {
        name: `channel ${fields.stream_id}`,
        description: "",
        rendered_description: "",
        invite_only: false,
        is_web_public: false,
        folder_id: null,
        is_recently_active: true,
        topics_policy: "inherit",
        default_code_block_language: "",
        subscriber_count: 3,
        can_subscribe_group: nobody_group,
        can_add_subscribers_group: nobody_group,
        can_administer_channel_group: nobody_group,
        can_move_messages_out_of_channel_group: nobody_group,
        can_move_messages_within_channel_group: nobody_group,
        can_delete_any_message_group: nobody_group,
        can_delete_own_message_group: nobody_group,
        can_send_message_group: everyone_group,
        can_remove_subscribers_group: nobody_group,
        can_resolve_topics_group: nobody_group,
        can_create_topic_group: everyone_group,
        history_public_to_subscribers: true,
        date_created: 1_764_000_000,
        creator_id: null,
        message_retention_days: null,
        stream_weekly_traffic: null,
        default_push_notifications: false,
        is_archived: false,
        ...fields,
    };
}

export function make_channel(fields: Partial<Channel> & {stream_id: number}): Channel {
    return {
        ...make_channel_info(fields),
        color: "#76ce90",
        is_muted: false,
        pin_to_top: false,
        is_newly_subscribed: false,
        desktop_notifications: null,
        audible_notifications: null,
        push_notifications: null,
        email_notifications: null,
        wildcard_mentions_notify: null,
        ...fields,
    };
}

const message_defaults = {
    sender_id: 8,
    sender_full_name: "King Hamlet",
    sender_email: "hamlet@zulip.com",
    avatar_url: null,
    timestamp: 1_764_500_000,
    content: "<p>Hello</p>",
    is_read: true,
    is_starred: false,
    hide_link_previews: false,
    is_collapsed: false,
    is_mentioned: false,
    is_stream_wildcard_mentioned: false,
    is_topic_wildcard_mentioned: false,
    is_mentioned_directly: false,
    has_alert_word: false,
    is_me_message: false,
    is_local_echo: false,
    last_edit_timestamp: undefined,
    last_moved_timestamp: undefined,
    is_historical: false,
};

export function make_channel_message(
    fields: Partial<ChannelMessage> & {id: number},
): ChannelMessage {
    return {
        ...message_defaults,
        reactions: [],
        submessages: [],
        type: "stream",
        stream_id: 9,
        topic: "lunch",
        ...fields,
    };
}

export function make_direct_message(fields: Partial<DirectMessage> & {id: number}): DirectMessage {
    return {
        ...message_defaults,
        reactions: [],
        submessages: [],
        type: "private",
        recipient_ids: [8, 11],
        ...fields,
    };
}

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
            [everyone_group]: make_user_group({
                id: everyone_group,
                name: "role:everyone",
                is_system_group: true,
                members: [8, 11, 12],
            }),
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

// Actions that record their calls and do nothing else.
export function make_fake_actions(): AppActions & {
    calls: unknown[][];
    // Typing notifications, apart from the other calls, since every
    // keystroke may make one.
    typing_calls: unknown[][];
    // The user ids of presence fetches, apart from the other calls,
    // since every user card of a user without presence makes one.
    presence_calls: number[];
} {
    const calls: unknown[][] = [];
    const typing_calls: unknown[][] = [];
    const presence_calls: number[] = [];
    const record =
        (name: string) =>
        async (...args: unknown[]): Promise<void> => {
            calls.push([name, ...args]);
            await Promise.resolve();
        };
    return {
        calls,
        typing_calls,
        presence_calls,
        load_narrow: record("load_narrow"),
        load_older: record("load_older"),
        load_recent_view_history: record("load_recent_view_history"),
        load_more_recent_view_history: record("load_more_recent_view_history"),
        load_newer: record("load_newer"),
        load_narrow_edge: record("load_narrow_edge"),
        find_dm_conversation: record("find_dm_conversation"),
        async check_narrow_matches(key, message_ids) {
            await Promise.resolve();
            calls.push(["check_narrow_matches", key, message_ids]);
            return new Set(message_ids);
        },
        // Finds no message; tests replace it to find one.
        async find_message_id(narrow: unknown, place: unknown) {
            calls.push(["find_message_id", narrow, place]);
            await Promise.resolve();
            return undefined;
        },
        load_narrow_updates: record("load_narrow_updates"),
        // Records the message, not the options.
        async send_message(to: unknown, content: string) {
            calls.push(["send_message", to, content]);
            await Promise.resolve();
        },
        async schedule_message(to: unknown, content: string, timestamp: number) {
            calls.push(["schedule_message", to, content, timestamp]);
            await Promise.resolve();
            return 70;
        },
        delete_scheduled_message: record("delete_scheduled_message"),
        async create_reminder(message_id: number, timestamp: number, note: string) {
            calls.push(["create_reminder", message_id, timestamp, note]);
            await Promise.resolve();
            return 17;
        },
        delete_reminder: record("delete_reminder"),
        resend_message: record("resend_message"),
        dismiss_failed_message(message_id: number) {
            calls.push(["dismiss_failed_message", message_id]);
        },
        load_channel_topics(channel_id: number) {
            calls.push(["load_channel_topics", channel_id]);
        },
        refresh_topics: record("refresh_topics"),
        fetch_channel_topics: record("fetch_channel_topics"),
        mark_as_read: record("mark_as_read"),
        mark_narrow_as_read: record("mark_narrow_as_read"),
        mark_narrow_as_unread: record("mark_narrow_as_unread"),
        set_topic_visibility_policy: record("set_topic_visibility_policy"),
        set_subscription_property: record("set_subscription_property"),
        set_user_muted: record("set_user_muted"),
        create_saved_snippet: record("create_saved_snippet"),
        edit_saved_snippet: record("edit_saved_snippet"),
        delete_saved_snippet: record("delete_saved_snippet"),
        set_navigation_view_pinned: record("set_navigation_view_pinned"),
        load_channel_subscribers: record("load_channel_subscribers"),
        subscribe_to_channel: record("subscribe_to_channel"),
        subscribe_users_to_channel: record("subscribe_users_to_channel"),
        unsubscribe_from_channel: record("unsubscribe_from_channel"),
        load_user_subscriptions: record("load_user_subscriptions"),
        subscribe_user: record("subscribe_user"),
        unsubscribe_user: record("unsubscribe_user"),
        set_user_group_member: record("set_user_group_member"),
        update_user: record("update_user"),
        reactivate_user: record("reactivate_user"),
        async load_user_presence(user_id: number) {
            presence_calls.push(user_id);
            await Promise.resolve();
        },
        load_all_presences: record("load_all_presences"),
        create_channel: record("create_channel"),
        create_user_group: record("create_user_group"),
        update_user_group: record("update_user_group"),
        update_user_group_membership: record("update_user_group_membership"),
        deactivate_user_group: record("deactivate_user_group"),
        send_invites: record("send_invites"),
        async create_invite_link(invitation: unknown) {
            calls.push(["create_invite_link", invitation]);
            await Promise.resolve();
            return "http://localhost:9991/join/abcdefghijklmnopqrstuvwx/";
        },
        toggle_reaction: record("toggle_reaction"),
        send_submessage: record("send_submessage"),
        toggle_starred: record("toggle_starred"),
        toggle_hide_link_previews: record("toggle_hide_link_previews"),
        set_collapsed: record("set_collapsed"),
        async get_raw_content(message_id: number) {
            calls.push(["get_raw_content", message_id]);
            await Promise.resolve();
            return `Raw content of ${message_id}`;
        },
        async get_message_location(message_id: number) {
            calls.push(["get_message_location", message_id]);
            await Promise.resolve();
            throw new Error("No such message");
        },
        async get_raw_contents(message_ids: readonly number[]) {
            calls.push(["get_raw_contents", message_ids]);
            await Promise.resolve();
            return new Map(message_ids.map((id) => [id, `Raw content of ${id}`]));
        },
        async get_read_receipts(message_id: number) {
            calls.push(["get_read_receipts", message_id]);
            await Promise.resolve();
            return [];
        },
        async edit_message(...args) {
            calls.push(["edit_message", ...args]);
            await Promise.resolve();
            return [];
        },
        move_messages: record("move_messages"),
        async get_message_history(message_id: number) {
            calls.push(["get_message_history", message_id]);
            await Promise.resolve();
            return [];
        },
        delete_message: record("delete_message"),
        async get_topic_message_id(channel_id: number, topic: string) {
            calls.push(["get_topic_message_id", channel_id, topic]);
            await Promise.resolve();
            return 1;
        },
        async get_topic_placement(channel_id: number, topic: string, message_id: number) {
            calls.push(["get_topic_placement", channel_id, topic, message_id]);
            await Promise.resolve();
            return {is_oldest: false, is_newest: false};
        },
        async fetch_channel_topic_names(channel_id: number) {
            calls.push(["fetch_channel_topic_names", channel_id]);
            await Promise.resolve();
            return ["lunch", "dinner"];
        },
        mark_one_time_notice_as_read: record("mark_one_time_notice_as_read"),
        toggle_topic_resolved: record("toggle_topic_resolved"),
        delete_topic: record("delete_topic"),
        unstar_all_messages_in_topic: record("unstar_all_messages_in_topic"),
        mark_as_unread_from: record("mark_as_unread_from"),
        set_enter_sends: record("set_enter_sends"),
        set_presence_enabled: record("set_presence_enabled"),
        set_user_list_style: record("set_user_list_style"),
        update_view_settings: record("update_view_settings"),
        mark_all_as_read: record("mark_all_as_read"),
        unstar_all_messages: record("unstar_all_messages"),
        update_user_status: record("update_user_status"),
        set_typing_status(to: unknown, op: string) {
            typing_calls.push([to, op]);
        },
        set_message_edit_typing_status(message_id: number, op: string) {
            typing_calls.push([{message_id}, op]);
        },
        async upload_file(file: File) {
            calls.push(["upload_file", file.name]);
            await Promise.resolve();
            return {url: `/user_uploads/2/ab/${file.name}`, filename: file.name};
        },
        async render_message(content: string) {
            calls.push(["render_message", content]);
            await Promise.resolve();
            return `<p>${content}</p>`;
        },
        async get_topic_summary(channel_id: number, topic: string) {
            calls.push(["get_topic_summary", channel_id, topic]);
            await Promise.resolve();
            return "<p>They chose tacos.</p>";
        },
        async has_thumbnail(path_id: string) {
            calls.push(["has_thumbnail", path_id]);
            await Promise.resolve();
            return true;
        },
        async get_upload_url(path: string) {
            calls.push(["get_upload_url", path]);
            await Promise.resolve();
            return `/temporary${path}`;
        },
        log_out() {
            calls.push(["log_out"]);
        },
        set_spectator_setting(name, value) {
            calls.push(["set_spectator_setting", name, value]);
        },
        log_in() {
            calls.push(["log_in"]);
        },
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

export function make_user_group(fields: Partial<UserGroup> & {id: number}): UserGroup {
    return {
        name: `group ${fields.id}`,
        description: "",
        members: [],
        direct_subgroup_ids: [],
        is_system_group: false,
        creator_id: null,
        date_created: null,
        can_mention_group: 9,
        can_manage_group: 9,
        can_add_members_group: 9,
        can_remove_members_group: 9,
        can_join_group: 9,
        can_leave_group: 9,
        deactivated: false,
        ...fields,
    };
}

export function make_scheduled_message(
    fields: Partial<ScheduledMessage> & {scheduled_message_id: number},
): ScheduledMessage {
    const base = {
        content: "Hello later",
        rendered_content: "<p>Hello later</p>",
        scheduled_delivery_timestamp: 1_764_600_000,
        failed: false,
    };
    if (fields.type === "private") {
        return {...base, user_ids: [8], ...fields};
    }
    return {...base, stream_id: 9, topic: "lunch", ...fields, type: "stream"};
}

export function make_reminder(fields: Partial<Reminder> & {reminder_id: number}): Reminder {
    return {
        content: "You requested a reminder for the following message.",
        rendered_content: "<p>You requested a reminder for the following message.</p>",
        scheduled_delivery_timestamp: 1_764_600_000,
        failed: false,
        reminder_target_message_id: 1,
        ...fields,
    };
}
