// What a channel notifies the user of, as one choice for the settings
// that decide it: whether the channel is muted, and the ways to be
// notified of each message.

import type {SubscriptionProperty} from "../api/channels.ts";
import {
    generalize_stream_notification_setting,
    receives_notifications,
} from "../state/channel_notifications.ts";
import type {AppState, Channel} from "../state/types.ts";

import {push_notifications_disabled} from "./channel_settings_data.ts";

export type NotifyLevel = "every_message" | "mentions" | "muted";

type NotifyState = Pick<AppState, "channels" | "user_settings" | "settings_data">;

export type MessageNotificationSetting =
    | "desktop_notifications"
    | "audible_notifications"
    | "push_notifications"
    | "email_notifications";

export const message_notification_settings: readonly MessageNotificationSetting[] = [
    "desktop_notifications",
    "audible_notifications",
    "push_notifications",
    "email_notifications",
];

function notifies_by(
    state: NotifyState,
    channel: Channel,
    setting: MessageNotificationSetting,
): boolean {
    return (
        !(setting === "push_notifications" && push_notifications_disabled(state)) &&
        receives_notifications(channel.stream_id, setting, state)
    );
}

export function channel_notify_level(state: NotifyState, channel: Channel): NotifyLevel {
    if (channel.is_muted) {
        return "muted";
    }
    return message_notification_settings.some((setting) => notifies_by(state, channel, setting))
        ? "every_message"
        : "mentions";
}

// How to notify of every message in a channel that does it in no way so
// far: as the user has it for all channels, or else on their devices.
function default_ways(state: NotifyState): MessageNotificationSetting[] {
    const possible = message_notification_settings.filter(
        (setting) => setting !== "push_notifications" || !push_notifications_disabled(state),
    );
    const usual = possible.filter(
        (setting) => state.user_settings[generalize_stream_notification_setting[setting]],
    );
    return usual.length > 0
        ? usual
        : possible.filter((setting) => setting !== "email_notifications");
}

export function notify_level_changes(
    state: NotifyState,
    channel: Channel,
    level: NotifyLevel,
): SubscriptionProperty[] {
    if (level === "muted") {
        // The rest stays, for topics that the user unmutes.
        return [{property: "is_muted", value: true}];
    }
    const current_ways = message_notification_settings.filter((setting) =>
        receives_notifications(channel.stream_id, setting, state),
    );
    const changes: SubscriptionProperty[] = [{property: "is_muted", value: false}];
    if (level === "mentions") {
        for (const property of current_ways) {
            changes.push({property, value: false});
        }
    } else if (current_ways.every((setting) => !notifies_by(state, channel, setting))) {
        for (const property of default_ways(state)) {
            changes.push({property, value: true});
        }
    }
    return changes;
}
