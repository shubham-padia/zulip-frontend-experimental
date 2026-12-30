// What the user is notified of in channels, as receives_notifications
// in zulip/zulip's web/src/stream_data.ts and its settings_config.ts
// (Apache-2.0).

import {strcmp} from "../util.ts";

import type {AppState, Channel, ChannelNotificationSettings} from "./types.ts";
import type {UserSettings} from "./user_settings.ts";

export type ChannelNotificationSetting = keyof ChannelNotificationSettings;

export const stream_specific_notification_settings: readonly ChannelNotificationSetting[] = [
    "desktop_notifications",
    "audible_notifications",
    "push_notifications",
    "email_notifications",
    "wildcard_mentions_notify",
];

// The user's setting for all channels that each of a channel's own
// settings falls back to.
export const generalize_stream_notification_setting = {
    desktop_notifications: "enable_stream_desktop_notifications",
    audible_notifications: "enable_stream_audible_notifications",
    push_notifications: "enable_stream_push_notifications",
    email_notifications: "enable_stream_email_notifications",
    wildcard_mentions_notify: "wildcard_mentions_notify",
} as const satisfies Record<ChannelNotificationSetting, keyof UserSettings>;

type ChannelNotificationsState = Pick<AppState, "channels" | "user_settings">;

export function receives_notifications(
    channel_id: number,
    notification_name: ChannelNotificationSetting,
    state: ChannelNotificationsState,
): boolean {
    const channel = state.channels[channel_id];
    if (channel === undefined) {
        return false;
    }
    return (
        channel[notification_name] ??
        state.user_settings[generalize_stream_notification_setting[notification_name]]
    );
}

// Whether a channel's own setting differs from the user's for all
// channels.
export function differs_from_all_channels(
    channel: Channel,
    setting: ChannelNotificationSetting,
    state: ChannelNotificationsState,
): boolean {
    return (
        receives_notifications(channel.stream_id, setting, state) !==
        state.user_settings[generalize_stream_notification_setting[setting]]
    );
}

export function has_own_notification_settings(
    channel: Channel,
    state: ChannelNotificationsState,
): boolean {
    return stream_specific_notification_settings.some((setting) =>
        differs_from_all_channels(channel, setting, state),
    );
}

// The channels that notify of something else than the user's settings
// for all channels say.
export function get_unmatched_streams_for_notification_settings(
    state: ChannelNotificationsState,
): Channel[] {
    return Object.values(state.channels)
        .filter((channel) => has_own_notification_settings(channel, state))
        .toSorted((a, b) => strcmp(a.name, b.name));
}
