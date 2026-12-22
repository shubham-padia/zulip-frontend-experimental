// The data behind a channel's settings pane, as zulip/zulip's
// web/src/stream_settings_data.ts, stream_edit.ts and
// settings_config.ts (Apache-2.0) derive it.

import * as z from "zod/mini";

import type {PermissionSettingConfig} from "../settings/realm_settings_data.ts";
import {permission_setting_config_schema} from "../settings/realm_settings_data.ts";
import {read_setting, read_user_setting} from "../settings/settings_data.ts";
import {is_organization_owner} from "../state/permissions.ts";
import type {
    AppState,
    Channel,
    ChannelInfo,
    ChannelNotificationSettings,
    GroupSettingValue,
} from "../state/types.ts";

import type {ChannelPrivacy} from "./channel_permissions.ts";
import {creatable_channel_privacies} from "./channel_permissions.ts";

// The feature level that added a channel's own default language for
// code blocks.
export const channel_code_language_feature_level = 530;

// The feature level that added whether a channel's new subscribers
// get mobile notifications.
export const channel_default_push_feature_level = 507;

// The feature level of a channel's topics_policy.
export const channel_topics_policy_feature_level = 392;
// Who can start new topics in a channel.
export const channel_create_topic_feature_level = 441;

export function channel_privacy(channel: ChannelInfo): ChannelPrivacy {
    if (channel.is_web_public) {
        return "web_public";
    }
    return channel.invite_only ? "private" : "public";
}

// The privacies the channel may be given: those the user may create,
// and the channel's own.
export function channel_privacy_options(
    state: Parameters<typeof creatable_channel_privacies>[0],
    channel: ChannelInfo,
): ChannelPrivacy[] {
    const allowed = new Set([...creatable_channel_privacies(state), channel_privacy(channel)]);
    const order: ChannelPrivacy[] = ["web_public", "public", "private"];
    return order.filter((privacy) => allowed.has(privacy));
}

// The parameters of PATCH /streams/{id} for a privacy. Public
// channels always share their history with new subscribers.
export function privacy_request_data(
    privacy: ChannelPrivacy,
    history_public_to_subscribers: boolean,
): {is_private: boolean; is_web_public: boolean; history_public_to_subscribers: boolean} {
    return {
        is_private: privacy === "private",
        is_web_public: privacy === "web_public",
        history_public_to_subscribers: privacy !== "private" || history_public_to_subscribers,
    };
}

export type NotificationSetting = keyof ChannelNotificationSettings;

export const notification_settings: readonly NotificationSetting[] = [
    "desktop_notifications",
    "audible_notifications",
    "push_notifications",
    "email_notifications",
    "wildcard_mentions_notify",
];

// The user's global setting for channels that a channel's
// notification setting falls back to.
const global_notification_setting: Record<NotificationSetting, string> = {
    desktop_notifications: "enable_stream_desktop_notifications",
    audible_notifications: "enable_stream_audible_notifications",
    push_notifications: "enable_stream_push_notifications",
    email_notifications: "enable_stream_email_notifications",
    wildcard_mentions_notify: "wildcard_mentions_notify",
};

export function global_notification_value(
    state: Pick<AppState, "settings_data">,
    setting: NotificationSetting,
): boolean {
    return (
        read_user_setting(state.settings_data, global_notification_setting[setting], z.boolean()) ??
        false
    );
}

// Whether the user gets a kind of notification for the channel, as
// the web app's receives_notifications.
export function receives_notifications(
    state: Pick<AppState, "settings_data">,
    channel: Channel,
    setting: NotificationSetting,
): boolean {
    return channel[setting] ?? global_notification_value(state, setting);
}

// Whether the organization turned off mobile notifications, which
// then cannot be turned on for a channel.
export function push_notifications_disabled(state: Pick<AppState, "settings_data">): boolean {
    return (
        read_setting(state.settings_data, "realm_push_notifications_enabled", z.boolean()) !== true
    );
}

const default_streams_schema = z.array(z.union([z.number(), z.object({stream_id: z.number()})]));

// Whether new users are subscribed to the channel. Register sends
// the default channels' ids, and default_streams events the channels.
export function is_default_channel(
    state: Pick<AppState, "settings_data">,
    channel_id: number,
): boolean {
    const defaults = read_setting(
        state.settings_data,
        "realm_default_streams",
        default_streams_schema,
    );
    return (
        defaults?.some((item) =>
            typeof item === "number" ? item === channel_id : item.stream_id === channel_id,
        ) ?? false
    );
}

// How the message retention setting shows a channel's value: the
// organization's default, forever, or a number of days.
export const retention_choice_schema = z.enum(["realm_default", "unlimited", "custom_period"]);
export type RetentionChoice = z.infer<typeof retention_choice_schema>;

export function retention_choice(days: number | null): RetentionChoice {
    if (days === null) {
        return "realm_default";
    }
    return days === -1 ? "unlimited" : "custom_period";
}

// The value message_retention_days takes for a choice, or undefined
// for a custom period that is not a positive whole number of days.
export function retention_request_value(
    choice: RetentionChoice,
    custom_days: string,
): "realm_default" | "unlimited" | number | undefined {
    if (choice !== "custom_period") {
        return choice;
    }
    const text = custom_days.trim();
    return /^\d+$/.test(text) && Number(text) > 0 ? Number(text) : undefined;
}

// The ids of the realm's announcement channels, to name in the
// archive dialog what archiving the channel turns off.
export type AnnouncementRole = "new_stream" | "signup" | "zulip_update" | "moderation_request";

export function channel_announcement_roles(
    state: Pick<AppState, "settings_data">,
    channel_id: number,
): AnnouncementRole[] {
    const settings: [AnnouncementRole, string][] = [
        ["moderation_request", "realm_moderation_request_channel_id"],
        ["new_stream", "realm_new_stream_announcements_stream_id"],
        ["signup", "realm_signup_announcements_stream_id"],
        ["zulip_update", "realm_zulip_update_announcements_stream_id"],
    ];
    return settings
        .filter(([, key]) => read_setting(state.settings_data, key, z.number()) === channel_id)
        .map(([role]) => role);
}

// The group settings of a channel, as the API names them.
export type ChannelGroupSettingName =
    | "can_subscribe_group"
    | "can_add_subscribers_group"
    | "can_remove_subscribers_group"
    | "can_send_message_group"
    | "can_create_topic_group"
    | "can_move_messages_within_channel_group"
    | "can_move_messages_out_of_channel_group"
    | "can_resolve_topics_group"
    | "can_delete_any_message_group"
    | "can_delete_own_message_group"
    | "can_administer_channel_group";

const channel_permission_settings_schema = z.object({
    stream: z.record(z.string(), permission_setting_config_schema),
});

// What the server allows in a channel group setting, from its
// server_supported_permission_settings. A server that does not say
// allows any group but everyone's and the internet's.
export function channel_permission_config(
    state: Pick<AppState, "settings_data">,
    setting_name: string,
): PermissionSettingConfig {
    return (
        read_setting(
            state.settings_data,
            "server_supported_permission_settings",
            channel_permission_settings_schema,
        )?.stream[setting_name] ?? {
            require_system_group: false,
            allow_internet_group: false,
            allow_nobody_group: true,
            allow_everyone_group: false,
            allowed_system_groups: [],
        }
    );
}

// Whether the user may change how long a channel keeps messages:
// owners of organizations whose plan allows it, as the web app's
// enable_or_disable_permission_settings_in_edit_panel.
// Whether a value of can_create_topic_group lets everyone start
// topics, guests too.
export function everyone_can_create_topics(state: AppState, value: GroupSettingValue): boolean {
    const everyone = Object.values(state.user_groups).find(
        (group) => group.is_system_group && group.name === "role:everyone",
    );
    return value === everyone?.id;
}

export function can_set_message_retention(
    state: Pick<AppState, "settings_data" | "users" | "current_user_id">,
): boolean {
    return (
        read_setting(state.settings_data, "zulip_plan_is_not_limited", z.boolean()) === true &&
        is_organization_owner(state)
    );
}

// The organization's message retention period, in days, or -1 for
// forever.
export function realm_message_retention_days(state: Pick<AppState, "settings_data">): number {
    return read_setting(state.settings_data, "realm_message_retention_days", z.number()) ?? -1;
}
