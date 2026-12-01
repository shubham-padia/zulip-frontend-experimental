// The personal settings that the Preferences and Notifications
// sections show, and that "Default user settings" shows as the
// organization's defaults for new users: their options, labels and
// rules, as zulip/zulip's web/src/settings_config.ts,
// information_density.ts and settings_notifications.ts (Apache-2.0).

import * as z from "zod/mini";

import {$t} from "../i18n.ts";

import type {SettingsData} from "./settings_data.ts";

export type SettingValue = string | number | boolean;

export type SettingOption = {value: SettingValue; label: string};

// Where a settings form reads and saves: the current user's own
// settings, or the organization's defaults for new users.
export type SettingsSource = "user" | "realm_default";

function is_record(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The register field that holds the settings of a source.
export function settings_object(
    data: SettingsData,
    source: SettingsSource,
): Record<string, unknown> {
    const value = data[source === "user" ? "user_settings" : "realm_user_settings_defaults"];
    return is_record(value) ? value : {};
}

export function read_source_setting<T>(
    data: SettingsData,
    source: SettingsSource,
    name: string,
    schema: z.ZodMiniType<T>,
): T | undefined {
    const parsed = schema.safeParse(settings_object(data, source)[name]);
    return parsed.success ? parsed.data : undefined;
}

export const color_scheme_codes = {automatic: 1, dark: 2, light: 3} as const;

export function twenty_four_hour_time_options(): SettingOption[] {
    return [
        {value: false, label: $t({defaultMessage: "12-hour clock (5:00 PM)"})},
        {value: true, label: $t({defaultMessage: "24-hour clock (17:00)"})},
    ];
}

export function demote_inactive_streams_options(): SettingOption[] {
    return [
        {value: 1, label: $t({defaultMessage: "Automatic"})},
        {value: 2, label: $t({defaultMessage: "Always"})},
        {value: 3, label: $t({defaultMessage: "Never"})},
    ];
}

export function web_mark_read_on_scroll_policy_options(): SettingOption[] {
    return [
        {value: 1, label: $t({defaultMessage: "Always"})},
        {value: 2, label: $t({defaultMessage: "Only in conversation views"})},
        {value: 3, label: $t({defaultMessage: "Never"})},
    ];
}

export function web_channel_default_view_options(): SettingOption[] {
    return [
        {value: 1, label: $t({defaultMessage: "Top topic in the channel"})},
        {value: 4, label: $t({defaultMessage: "Top unread topic in the channel"})},
        {value: 3, label: $t({defaultMessage: "List of topics"})},
        {value: 2, label: $t({defaultMessage: "Channel feed"})},
    ];
}

export function user_list_style_options(): SettingOption[] {
    return [
        {value: 1, label: $t({defaultMessage: "Compact"})},
        {value: 2, label: $t({defaultMessage: "Show status text"})},
        {value: 3, label: $t({defaultMessage: "Show avatar"})},
    ];
}

export function web_animate_image_previews_options(): SettingOption[] {
    return [
        {value: "always", label: $t({defaultMessage: "Always"})},
        {value: "on_hover", label: $t({defaultMessage: "On hover"})},
        {value: "never", label: $t({defaultMessage: "Only in image viewer"})},
    ];
}

export function resolved_topic_notice_auto_read_policy_options(): SettingOption[] {
    return [
        {value: "always", label: $t({defaultMessage: "Always"})},
        {value: "except_followed", label: $t({defaultMessage: "Except in topics I'm following"})},
        {value: "never", label: $t({defaultMessage: "Never"})},
    ];
}

export function web_stream_unreads_count_display_policy_options(): SettingOption[] {
    return [
        {value: 1, label: $t({defaultMessage: "All channels"})},
        {value: 2, label: $t({defaultMessage: "Unmuted channels and topics"})},
        {value: 3, label: $t({defaultMessage: "No channels"})},
    ];
}

export function web_home_view_options(): SettingOption[] {
    return [
        {value: "inbox", label: $t({defaultMessage: "Inbox"})},
        {value: "recent", label: $t({defaultMessage: "Recent conversations"})},
        {value: "all_messages", label: $t({defaultMessage: "Combined feed"})},
    ];
}

export function email_address_visibility_options(): SettingOption[] {
    return [
        {value: 1, label: $t({defaultMessage: "Admins, moderators, members and guests"})},
        {value: 2, label: $t({defaultMessage: "Admins, moderators and members"})},
        {value: 5, label: $t({defaultMessage: "Admins and moderators"})},
        {value: 3, label: $t({defaultMessage: "Admins only"})},
        {value: 4, label: $t({defaultMessage: "Nobody"})},
    ];
}

export function automatically_follow_or_unmute_topics_policy_options(): SettingOption[] {
    return [
        {value: 1, label: $t({defaultMessage: "Topics I participate in"})},
        {value: 2, label: $t({defaultMessage: "Topics I send a message to"})},
        {value: 3, label: $t({defaultMessage: "Topics I start"})},
        {value: 4, label: $t({defaultMessage: "Never"})},
    ];
}

export function realm_name_in_email_notifications_policy_options(): SettingOption[] {
    return [
        {value: 1, label: $t({defaultMessage: "Automatic"})},
        {value: 2, label: $t({defaultMessage: "Always"})},
        {value: 3, label: $t({defaultMessage: "Never"})},
    ];
}

export function desktop_icon_count_display_options(): SettingOption[] {
    return [
        {value: 1, label: $t({defaultMessage: "All unread messages"})},
        {value: 2, label: $t({defaultMessage: "DMs, mentions, and followed topics"})},
        {value: 3, label: $t({defaultMessage: "DMs and mentions"})},
        {value: 4, label: $t({defaultMessage: "None"})},
    ];
}

// The option a <select> value names, so that the setting is saved
// with its own type, such as 2 or true rather than "2" or "true".
export function option_for_select_value(
    options: readonly SettingOption[],
    select_value: string,
): SettingOption | undefined {
    return options.find((option) => String(option.value) === select_value);
}

// Font size and line spacing, as the web app's information_density.ts.
export type InformationDensitySetting = "web_font_size_px" | "web_line_height_percent";

export const information_density_values: Record<
    InformationDensitySetting,
    {default: number; minimum: number; maximum: number; step: number}
> = {
    web_font_size_px: {default: 16, minimum: 12, maximum: 20, step: 1},
    web_line_height_percent: {default: 140, minimum: 122, maximum: 158, step: 9},
};

// The line heights the buttons step through. The server accepts any
// whole percent, which another client may have set.
const line_height_steps = [122, 131, 140, 149, 158];

// The value after a press of the + or − button: one step on, or the
// nearest offered value for one the buttons do not offer, within the
// limits.
export function next_information_density_value(
    setting: InformationDensitySetting,
    current: number,
    direction: "increase" | "decrease",
): number {
    const values = information_density_values[setting];
    let next = direction === "increase" ? current + values.step : current - values.step;
    if (setting === "web_line_height_percent" && !line_height_steps.includes(current)) {
        next =
            (direction === "increase"
                ? line_height_steps.find((step) => step > current)
                : line_height_steps.findLast((step) => step < current)) ?? next;
    }
    return Math.min(values.maximum, Math.max(values.minimum, next));
}

// The line spacing as steps from the default, such as "+1" or "-0.5".
export function line_height_display_value(percent: number): string {
    const values = information_density_values.web_line_height_percent;
    const steps = (percent - values.default) / values.step;
    const shown = Number.isSafeInteger(steps) ? steps.toString() : steps.toFixed(1);
    return steps > 0 ? `+${shown}` : shown;
}

// The delays offered for message notification emails, in seconds.
export function email_notifications_batching_period_options(): {
    value: number;
    label: string;
}[] {
    return [
        {value: 60 * 2, label: $t({defaultMessage: "2 minutes"})},
        {value: 60 * 5, label: $t({defaultMessage: "5 minutes"})},
        {value: 60 * 10, label: $t({defaultMessage: "10 minutes"})},
        {value: 60 * 30, label: $t({defaultMessage: "30 minutes"})},
        {value: 60 * 60, label: $t({defaultMessage: "1 hour"})},
        {value: 60 * 60 * 6, label: $t({defaultMessage: "6 hours"})},
        {value: 60 * 60 * 24, label: $t({defaultMessage: "1 day"})},
        {value: 60 * 60 * 24 * 7, label: $t({defaultMessage: "1 week"})},
    ];
}

export function is_offered_batching_period(seconds: number): boolean {
    return email_notifications_batching_period_options().some((option) => option.value === seconds);
}

// Seconds from the custom delay field, in minutes, as the web app's
// settings_components.parse_time_limit; undefined if it is not a
// positive number.
export function parse_batching_period_minutes(text: string): number | undefined {
    const minutes = Number(text.trim());
    if (text.trim() === "" || Number.isNaN(minutes) || minutes <= 0) {
        return undefined;
    }
    return Math.floor(Number.parseFloat(minutes.toFixed(1)) * 60);
}

// The columns of the notification triggers table.
export type NotificationColumn = "visual" | "audio" | "mobile" | "email" | "all_mentions";

export const notification_columns: NotificationColumn[] = [
    "visual",
    "audio",
    "mobile",
    "email",
    "all_mentions",
];

export type NotificationRow = {
    key: "stream" | "pm_mention" | "followed_topic";
    label: () => string;
    help_url?: string;
    // The setting of each column, in column order; undefined for a
    // column that does not apply, which shows a disabled checkbox.
    settings: (string | undefined)[];
};

export const stream_notification_settings = [
    "enable_stream_desktop_notifications",
    "enable_stream_audible_notifications",
    "enable_stream_push_notifications",
    "enable_stream_email_notifications",
    "wildcard_mentions_notify",
];

export const pm_mention_notification_settings = [
    "enable_desktop_notifications",
    "enable_sounds",
    "enable_offline_push_notifications",
    "enable_offline_email_notifications",
];

export const followed_topic_notification_settings = [
    "enable_followed_topic_desktop_notifications",
    "enable_followed_topic_audible_notifications",
    "enable_followed_topic_push_notifications",
    "enable_followed_topic_email_notifications",
    "enable_followed_topic_wildcard_mentions_notify",
];

export const notification_rows: NotificationRow[] = [
    {
        key: "stream",
        label: () => $t({defaultMessage: "Channels"}),
        settings: stream_notification_settings,
    },
    {
        key: "pm_mention",
        label: () => $t({defaultMessage: "DMs, mentions, and alerts"}),
        settings: [...pm_mention_notification_settings, undefined],
    },
    {
        key: "followed_topic",
        label: () => $t({defaultMessage: "Followed topics"}),
        help_url: "/help/follow-a-topic",
        settings: followed_topic_notification_settings,
    },
];

// Whether turning off a DM and mention setting would leave none on,
// so that the web app asks first. Mobile notifications count only
// when the server can send them.
export function disables_all_pm_mention_notifications(
    setting: string,
    value: SettingValue,
    is_on: (setting: string) => boolean,
    push_notifications_enabled: boolean,
): boolean {
    if (value !== false || !pm_mention_notification_settings.includes(setting)) {
        return false;
    }
    const enabled = pm_mention_notification_settings.filter(
        (name) =>
            is_on(name) &&
            (push_notifications_enabled || name !== "enable_offline_push_notifications"),
    );
    return enabled.length === 1 && enabled[0] === setting;
}

// The notification settings a channel subscription may override, and
// the user setting each one falls back to.
export type ChannelNotificationSetting =
    | "desktop_notifications"
    | "audible_notifications"
    | "push_notifications"
    | "email_notifications"
    | "wildcard_mentions_notify";

export const channel_notification_settings: ChannelNotificationSetting[] = [
    "desktop_notifications",
    "audible_notifications",
    "push_notifications",
    "email_notifications",
    "wildcard_mentions_notify",
];

export const general_channel_notification_setting: Record<ChannelNotificationSetting, string> = {
    desktop_notifications: "enable_stream_desktop_notifications",
    audible_notifications: "enable_stream_audible_notifications",
    push_notifications: "enable_stream_push_notifications",
    email_notifications: "enable_stream_email_notifications",
    wildcard_mentions_notify: "wildcard_mentions_notify",
};

const subscription_notification_schema = z.object({
    stream_id: z.number(),
    desktop_notifications: z.optional(z.nullable(z.boolean())),
    audible_notifications: z.optional(z.nullable(z.boolean())),
    push_notifications: z.optional(z.nullable(z.boolean())),
    email_notifications: z.optional(z.nullable(z.boolean())),
    wildcard_mentions_notify: z.optional(z.nullable(z.boolean())),
});

export type ChannelNotificationOverrides = Partial<
    Record<ChannelNotificationSetting, boolean | null | undefined>
>;

// Each subscribed channel's own notification settings, by channel
// id; null or missing where the channel follows the user's setting.
export function channel_notification_overrides(
    data: SettingsData,
): Record<number, ChannelNotificationOverrides> {
    const subscriptions = data["subscriptions"];
    const overrides: Record<number, ChannelNotificationOverrides> = {};
    if (!Array.isArray(subscriptions)) {
        return overrides;
    }
    for (const subscription of subscriptions) {
        const parsed = subscription_notification_schema.safeParse(subscription);
        if (parsed.success) {
            const {stream_id, ...settings} = parsed.data;
            overrides[stream_id] = settings;
        }
    }
    return overrides;
}

// Whether a channel notifies of one kind: its own setting, or the
// user's, as the web app's stream_data.receives_notifications.
export function channel_receives_notifications(
    overrides: ChannelNotificationOverrides | undefined,
    setting: ChannelNotificationSetting,
    user_setting: (name: string) => boolean,
): boolean {
    return overrides?.[setting] ?? user_setting(general_channel_notification_setting[setting]);
}

// Whether any of a channel's notification settings differs from the
// user's, which gives it a row of its own in the table.
export function channel_has_custom_notifications(
    overrides: ChannelNotificationOverrides | undefined,
    user_setting: (name: string) => boolean,
): boolean {
    return channel_notification_settings.some(
        (setting) =>
            channel_receives_notifications(overrides, setting, user_setting) !==
            user_setting(general_channel_notification_setting[setting]),
    );
}

// The URL of a notification sound, in the format the browser plays.
export function notification_sound_url(sound: string, can_play_ogg: boolean): string {
    const extension = can_play_ogg ? "ogg" : "mp3";
    return `/static/audio/notification_sounds/${encodeURIComponent(sound)}.${extension}`;
}

// The notification sound field is off unless an audible
// notification is on, as in the web app.
export const audible_notification_settings = [
    "enable_sounds",
    "enable_stream_audible_notifications",
    "enable_followed_topic_audible_notifications",
];
