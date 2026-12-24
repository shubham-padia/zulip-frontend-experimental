// Builds the client state from a POST /register response.

import type {
    RegisterResponse,
    ServerChannel,
    ServerChannelFolder,
    ServerCustomProfileField,
    ServerSubscription,
    ServerUser,
} from "../api/register.ts";
import type {ServerReminder} from "../api/reminders.ts";
import type {ServerScheduledMessage} from "../api/scheduled_messages.ts";
import {default_page_params} from "../api/server_page.ts";
import {pm_lookup_key_from_user_ids} from "../people.ts";
import {build_settings_data} from "../settings/settings_data.ts";
import {name_key, sorted_ids} from "../util.ts";

import {set_presences} from "./presence.ts";
import {load_page_params} from "./session_renewal.ts";
import type {
    AppState,
    Channel,
    ChannelFolder,
    ChannelInfo,
    CustomProfileField,
    GifProvider,
    GroupSettingValue,
    Reminder,
    ScheduledMessage,
    TopicSummary,
    User,
} from "./types.ts";
import {count_unread_topics} from "./unread.ts";
import {set_user_status} from "./user_status.ts";
import {convert_user_topic} from "./user_topics.ts";

// A group setting that no one has.
const nobody: GroupSettingValue = {direct_members: [], direct_subgroups: []};

export function convert_channel(channel: ServerChannel): ChannelInfo {
    return {
        stream_id: channel.stream_id,
        name: channel.name,
        description: channel.description,
        rendered_description: channel.rendered_description,
        invite_only: channel.invite_only,
        is_web_public: channel.is_web_public,
        folder_id: channel.folder_id ?? null,
        is_recently_active: channel.is_recently_active,
        topics_policy: channel.topics_policy ?? "inherit",
        default_code_block_language: channel.default_code_block_language ?? "",
        subscriber_count: channel.subscriber_count,
        can_subscribe_group: channel.can_subscribe_group,
        can_add_subscribers_group: channel.can_add_subscribers_group,
        can_administer_channel_group: channel.can_administer_channel_group,
        can_move_messages_out_of_channel_group:
            channel.can_move_messages_out_of_channel_group ?? nobody,
        can_move_messages_within_channel_group:
            channel.can_move_messages_within_channel_group ?? nobody,
        can_delete_any_message_group: channel.can_delete_any_message_group ?? nobody,
        can_delete_own_message_group: channel.can_delete_own_message_group ?? nobody,
        can_send_message_group: channel.can_send_message_group,
        can_remove_subscribers_group: channel.can_remove_subscribers_group,
        can_resolve_topics_group: channel.can_resolve_topics_group ?? nobody,
        can_create_topic_group: channel.can_create_topic_group ?? nobody,
        history_public_to_subscribers: channel.history_public_to_subscribers,
        date_created: channel.date_created,
        creator_id: channel.creator_id,
        message_retention_days: channel.message_retention_days,
        stream_weekly_traffic: channel.stream_weekly_traffic,
        default_push_notifications: channel.default_push_notifications,
        is_archived: channel.is_archived,
    };
}

export function convert_subscription(subscription: ServerSubscription): Channel {
    return {
        ...convert_channel(subscription),
        color: subscription.color,
        is_muted: subscription.is_muted,
        pin_to_top: subscription.pin_to_top,
        is_newly_subscribed: false,
        desktop_notifications: subscription.desktop_notifications,
        audible_notifications: subscription.audible_notifications,
        push_notifications: subscription.push_notifications,
        email_notifications: subscription.email_notifications,
        wildcard_mentions_notify: subscription.wildcard_mentions_notify,
    };
}

// A subscribed channel without the user's own settings for it, as
// it is once they unsubscribe.
export function channel_info_of(channel: Channel): ChannelInfo {
    const {
        color,
        is_muted,
        pin_to_top,
        is_newly_subscribed,
        desktop_notifications,
        audible_notifications,
        push_notifications,
        email_notifications,
        wildcard_mentions_notify,
        ...info
    } = channel;
    return info;
}

export function convert_channel_folder(folder: ServerChannelFolder): ChannelFolder {
    return {
        id: folder.id,
        name: folder.name,
        description: folder.description,
        rendered_description: folder.rendered_description,
        order: folder.order ?? folder.id,
        is_archived: folder.is_archived,
    };
}

export function convert_muted_users(
    muted_users: RegisterResponse["muted_users"],
): AppState["muted_users"] {
    return Object.fromEntries(muted_users.map(({id, timestamp}) => [id, timestamp]));
}

export function convert_user(user: ServerUser, is_active: boolean): User {
    return {
        user_id: user.user_id,
        full_name: user.full_name,
        email: user.email,
        avatar_url: user.avatar_url ?? null,
        avatar_version: user.avatar_version ?? 0,
        is_bot: user.is_bot,
        is_active,
        is_guest: user.is_guest,
        role: user.role,
        delivery_email: user.delivery_email ?? null,
        timezone: user.timezone ?? "",
        profile_data: Object.fromEntries(
            Object.entries(user.profile_data ?? {}).map(([id, {value, rendered_value = null}]) => [
                Number(id),
                {value, rendered_value},
            ]),
        ),
        date_joined: user.date_joined ?? "",
        bot_type: user.bot_type ?? null,
        bot_owner_id: user.bot_owner_id ?? null,
        is_system_bot: user.is_system_bot === true,
        is_imported_stub: user.is_imported_stub === true,
        is_deleted: user.is_deleted === true,
    };
}

function unread_mentions(
    mention_ids: number[],
    unread_message_ids: Record<number, true>,
): Pick<AppState, "unread_mention_ids" | "unread_mention_count"> {
    const unread_mention_ids: Record<number, true> = {};
    for (const message_id of mention_ids) {
        if (unread_message_ids[message_id] !== undefined) {
            unread_mention_ids[message_id] = true;
        }
    }
    return {unread_mention_ids, unread_mention_count: Object.keys(unread_mention_ids).length};
}

// The one-time notices to show and actions to do, by name. Other kinds
// of onboarding steps, which older servers sent, are left out.
export function convert_one_time_notices(
    steps: readonly {type: string; name: string}[],
): Record<string, true> {
    return Object.fromEntries(
        steps
            .filter((step) => step.type === "one_time_notice" || step.type === "one_time_action")
            .map((step) => [step.name, true]),
    );
}

export function convert_custom_profile_fields(
    fields: ServerCustomProfileField[],
): CustomProfileField[] {
    return fields
        .map((field) => ({
            ...field,
            display_in_profile_summary: field.display_in_profile_summary ?? false,
            required: field.required ?? false,
            editable_by_user: field.editable_by_user ?? true,
            use_for_user_matching: field.use_for_user_matching ?? false,
        }))
        .toSorted((a, b) => a.order - b.order);
}

export function convert_scheduled_message(
    scheduled_message: ServerScheduledMessage,
): ScheduledMessage {
    const fields = {
        scheduled_message_id: scheduled_message.scheduled_message_id,
        content: scheduled_message.content,
        rendered_content: scheduled_message.rendered_content,
        scheduled_delivery_timestamp: scheduled_message.scheduled_delivery_timestamp,
        failed: scheduled_message.failed,
    };
    return scheduled_message.type === "stream"
        ? {
              ...fields,
              type: "stream",
              stream_id: scheduled_message.to,
              topic: scheduled_message.topic,
          }
        : {
              ...fields,
              type: "private",
              user_ids: sorted_ids(scheduled_message.to),
          };
}

export function convert_reminder(reminder: ServerReminder): Reminder {
    return {
        reminder_id: reminder.reminder_id,
        content: reminder.content,
        rendered_content: reminder.rendered_content,
        scheduled_delivery_timestamp: reminder.scheduled_delivery_timestamp,
        failed: reminder.failed,
        reminder_target_message_id: reminder.reminder_target_message_id,
    };
}

// As the web app's gif_picker_ui.get_gif_network: Tenor, then KLIPY,
// then GIPHY, whichever the server has a key for first.
function gif_provider(response: RegisterResponse): GifProvider | undefined {
    const keys: [GifProvider["name"], string | undefined][] = [
        ["tenor", response.tenor_api_key],
        ["klipy", response.klipy_api_key],
        ["giphy", response.giphy_api_key],
    ];
    for (const [name, api_key] of keys) {
        if (api_key !== undefined && api_key !== "") {
            return {name, api_key};
        }
    }
    return undefined;
}

export function build_initial_state(response: RegisterResponse): AppState {
    const users: Record<number, User> = {};
    for (const user of response.realm_non_active_users) {
        users[user.user_id] = convert_user(user, false);
    }
    for (const user of [...response.realm_users, ...response.cross_realm_bots]) {
        users[user.user_id] = convert_user(user, true);
    }

    const channels: Record<number, Channel> = {};
    const topics: Record<number, TopicSummary[]> = {};
    const archived_channels: Record<number, ChannelInfo | Channel> = {};
    for (const subscription of response.subscriptions) {
        if (subscription.is_archived) {
            archived_channels[subscription.stream_id] = convert_subscription(subscription);
            continue;
        }
        channels[subscription.stream_id] = convert_subscription(subscription);
        topics[subscription.stream_id] = [];
    }
    const unsubscribed_channels: Record<number, ChannelInfo> = {};
    for (const channel of [...response.unsubscribed, ...response.never_subscribed]) {
        if (channel.is_archived) {
            archived_channels[channel.stream_id] = convert_channel(channel);
            continue;
        }
        unsubscribed_channels[channel.stream_id] = convert_channel(channel);
    }

    const unread_message_ids: Record<number, true> = {};
    const unread_channel_messages: AppState["unread_channel_messages"] = {};
    const unread_msgs = response.unread_msgs;
    for (const {stream_id, topic, unread_message_ids: ids} of unread_msgs.streams) {
        for (const message_id of ids) {
            unread_message_ids[message_id] = true;
            unread_channel_messages[message_id] = {stream_id, topic};
        }
        // Until a channel's topics are fetched, its topics with unread
        // messages are the ones known.
        topics[stream_id]?.push({topic, max_message_id: Math.max(...ids)});
    }
    let unread_direct_message_count = 0;
    const unread_direct_messages: AppState["unread_direct_messages"] = {};
    const unread_direct_message_counts: AppState["unread_direct_message_counts"] = {};
    const direct_conversations = [
        ...unread_msgs.pms.map(({other_user_id, unread_message_ids: ids}) => ({
            conversation: String(other_user_id),
            ids,
        })),
        // A group's user_ids_string includes the current user.
        ...unread_msgs.huddles.map(({user_ids_string, unread_message_ids: ids}) => ({
            conversation: pm_lookup_key_from_user_ids(
                user_ids_string.split(",").map(Number),
                response.user_id,
            ),
            ids,
        })),
    ];
    for (const {conversation, ids} of direct_conversations) {
        for (const message_id of ids) {
            unread_message_ids[message_id] = true;
            unread_direct_messages[message_id] = conversation;
            unread_direct_message_count += 1;
            unread_direct_message_counts[conversation] =
                (unread_direct_message_counts[conversation] ?? 0) + 1;
        }
    }
    for (const channel_topics of Object.values(topics)) {
        channel_topics.sort((a, b) => b.max_message_id - a.max_message_id);
    }

    const user_topics: AppState["user_topics"] = {};
    for (const server_user_topic of response.user_topics) {
        const {stream_id, topic_name} = server_user_topic;
        const user_topic = convert_user_topic(server_user_topic);
        if (user_topic !== undefined) {
            (user_topics[stream_id] ??= {})[name_key(topic_name)] = user_topic;
        }
    }

    const state: AppState = {
        old_unreads_missing: unread_msgs.old_unreads_missing,
        settings_data: build_settings_data(response.raw),
        realm: {
            realm_name: response.realm_name,
            realm_icon_url: response.realm_icon_url,
            realm_url: response.realm_url,
            realm_default_external_accounts: Object.fromEntries(
                Object.entries(response.realm_default_external_accounts ?? {}).map(
                    ([subtype, {url_pattern}]) => [subtype, url_pattern],
                ),
            ),
            zulip_feature_level: response.zulip_feature_level,
            max_message_length: response.max_message_length,
            max_topic_length: response.max_topic_length,
            max_file_upload_size_mib: response.max_file_upload_size_mib,
            server_typing_started_wait_period_milliseconds:
                response.server_typing_started_wait_period_milliseconds,
            server_typing_stopped_wait_period_milliseconds:
                response.server_typing_stopped_wait_period_milliseconds,
            server_typing_started_expiry_period_milliseconds:
                response.server_typing_started_expiry_period_milliseconds,
            realm_topics_policy:
                response.realm_topics_policy ??
                (response.realm_mandatory_topics === true
                    ? "disable_empty_topic"
                    : "allow_empty_topic"),
            realm_empty_topic_display_name: response.realm_empty_topic_display_name,
            realm_enable_guest_user_indicator: response.realm_enable_guest_user_indicator,
            server_supported_permission_settings: response.server_supported_permission_settings,
            realm_waiting_period_threshold: response.realm_waiting_period_threshold,
            realm_enable_guest_user_dm_warning:
                response.realm_enable_guest_user_dm_warning ?? false,
            realm_presence_disabled: response.realm_presence_disabled,
            demo_organization_scheduled_deletion_date:
                response.demo_organization_scheduled_deletion_date,
            server_needs_upgrade: response.server_needs_upgrade,
            server_presence_ping_interval_seconds: response.server_presence_ping_interval_seconds,
            server_presence_offline_threshold_seconds:
                response.server_presence_offline_threshold_seconds,
            server_emoji_data_url: response.server_emoji_data_url,
            realm_default_code_block_language: response.realm_default_code_block_language,
            realm_can_mention_many_users_group: response.realm_can_mention_many_users_group,
            realm_can_add_subscribers_group: response.realm_can_add_subscribers_group,
            realm_direct_message_permission_group: response.realm_direct_message_permission_group,
            realm_direct_message_initiator_group: response.realm_direct_message_initiator_group,
            realm_can_create_public_channel_group: response.realm_can_create_public_channel_group,
            realm_can_create_private_channel_group: response.realm_can_create_private_channel_group,
            realm_can_create_web_public_channel_group:
                response.realm_can_create_web_public_channel_group,
            realm_can_invite_users_group: response.realm_can_invite_users_group,
            realm_create_multiuse_invite_group: response.realm_create_multiuse_invite_group,
            realm_can_manage_all_groups: response.realm_can_manage_all_groups,
            realm_enable_spectator_access: response.realm_enable_spectator_access,
            server_web_public_streams_enabled: response.server_web_public_streams_enabled,
            max_stream_name_length: response.max_stream_name_length,
            max_stream_description_length: response.max_stream_description_length,
            stop_words: response.stop_words ?? [],
            max_reminder_note_length: response.max_reminder_note_length,
            realm_allow_message_editing: response.realm_allow_message_editing,
            realm_message_content_edit_limit_seconds:
                response.realm_message_content_edit_limit_seconds,
            realm_message_content_delete_limit_seconds:
                response.realm_message_content_delete_limit_seconds,
            realm_move_messages_within_stream_limit_seconds:
                response.realm_move_messages_within_stream_limit_seconds,
            realm_move_messages_between_streams_limit_seconds:
                response.realm_move_messages_between_streams_limit_seconds,
            realm_can_delete_any_message_group: response.realm_can_delete_any_message_group,
            realm_can_delete_own_message_group: response.realm_can_delete_own_message_group,
            realm_can_move_messages_between_channels_group:
                response.realm_can_move_messages_between_channels_group,
            realm_can_move_messages_between_topics_group:
                response.realm_can_move_messages_between_topics_group,
            realm_can_resolve_topics_group: response.realm_can_resolve_topics_group,
            realm_message_edit_history_visibility_policy:
                response.realm_message_edit_history_visibility_policy ??
                (response.realm_allow_edit_history === false ? "none" : "all"),
            realm_enable_read_receipts: response.realm_enable_read_receipts,
            realm_can_create_groups: response.realm_can_create_groups,
            realm_can_access_all_users_group: response.realm_can_access_all_users_group,
            realm_welcome_message_custom_text: response.realm_welcome_message_custom_text ?? "",
            realm_default_streams: response.realm_default_streams,
            gif_provider: gif_provider(response),
            realm_gif_rating_policy:
                response.realm_gif_rating_policy ?? response.realm_giphy_rating ?? 0,
            gif_rating_policy_options: Object.fromEntries(
                Object.entries(
                    response.gif_rating_policy_options ??
                        response.gif_rating_options ??
                        response.giphy_rating_options ??
                        {},
                ).map(([rating, {id}]) => [rating, id]),
            ),
        },
        current_user_id: response.user_id,
        is_spectator: response.queue_id === null,
        page_params: load_page_params(response.user_id) ?? default_page_params,
        users,
        custom_profile_fields: convert_custom_profile_fields(response.custom_profile_fields),
        channels,
        channel_folders: Object.fromEntries(
            (response.channel_folders ?? []).map((folder) => [
                folder.id,
                convert_channel_folder(folder),
            ]),
        ),
        unsubscribed_channels,
        archived_channels,
        channel_ids_by_old_name: {},
        channel_subscribers: {},
        user_subscriptions: {},
        topics,
        fetched_topics: {},
        topics_of_deleted_messages: {},
        moves_of_unloaded_messages: [],
        messages: {},
        narrows: {},
        held_from_id: null,
        unread_message_ids,
        unread_channel_messages,
        unread_topic_counts: count_unread_topics(unread_channel_messages),
        unread_direct_message_count,
        unread_direct_messages,
        unread_direct_message_counts,
        // As unread.ts, only the mentions among the unread messages
        // the register response lists count.
        ...unread_mentions(unread_msgs.mentions, unread_message_ids),
        starred_message_ids: Object.fromEntries(
            response.starred_messages.map((message_id) => [message_id, true]),
        ),
        starred_message_count: new Set(response.starred_messages).size,
        scheduled_messages: Object.fromEntries(
            response.scheduled_messages.map((scheduled_message) => [
                scheduled_message.scheduled_message_id,
                convert_scheduled_message(scheduled_message),
            ]),
        ),
        reminders: Object.fromEntries(
            (response.reminders ?? []).map((reminder) => [
                reminder.reminder_id,
                convert_reminder(reminder),
            ]),
        ),
        url_embed_preview: undefined,
        user_settings: response.user_settings,
        user_topics,
        presences: {},
        presence_last_update_id: -1,
        has_all_presences: false,
        user_status_texts: {},
        user_status_emoji: {},
        muted_users: convert_muted_users(response.muted_users),
        one_time_notices: convert_one_time_notices(response.onboarding_steps ?? []),
        navigation_tour_video_url: response.navigation_tour_video_url ?? null,
        realm_emoji: response.realm_emoji,
        realm_linkifiers: response.realm_linkifiers,
        saved_snippets: Object.fromEntries(
            response.saved_snippets.map((snippet) => [snippet.id, snippet]),
        ),
        navigation_views: Object.fromEntries(
            (response.navigation_views ?? []).map((view) => [view.fragment, view]),
        ),
        incoming_webhook_integrations: response.realm_incoming_webhook_bots.map(
            ({name, display_name, all_event_types, url_options}) => ({
                name,
                display_name,
                all_event_types,
                url_options: (url_options ?? []).map(({key, label, input_type, validator}) => ({
                    key,
                    label,
                    input_type: input_type ?? validator ?? "",
                })),
            }),
        ),
        local_echo_ids: [],
        recent_dm_conversations: Object.fromEntries(
            response.recent_private_conversations.map(({user_ids, max_message_id}) => [
                pm_lookup_key_from_user_ids(user_ids, response.user_id),
                max_message_id,
            ]),
        ),
        user_groups: Object.fromEntries(
            response.realm_user_groups.map((group) => [group.id, group]),
        ),
        recent_view_history: {
            status: "not_loaded",
            oldest_message_id: undefined,
            found_oldest: false,
        },
        typing_user_ids: {},
    };
    set_presences(
        state,
        response.presences,
        response.server_timestamp,
        response.presence_last_update_id ?? -1,
    );
    for (const [user_id, status] of Object.entries(response.user_status)) {
        set_user_status(state, Number(user_id), status);
    }
    return state;
}
