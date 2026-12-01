// What the scheduled messages view, the compose box's schedule
// options and its scheduled message notice show, as in zulip/zulip's
// web/src/scheduled_messages.ts, scheduled_messages_overlay_ui.ts and
// scheduled_messages_feed_ui.ts (Apache-2.0).

import type {ComposeStartOptions} from "../compose/compose_state.ts";
import {$t, intl} from "../i18n.ts";
import {time_format_options} from "../message_feed/time_format.ts";
import type {Narrow} from "../narrow_url.ts";
import type {AppState, MessageRecipient, ScheduledMessage} from "../state/types.ts";
import {same_ids} from "../util.ts";

// The server sends a scheduled message no sooner than this.
export const MINIMUM_SCHEDULED_MESSAGE_DELAY_SECONDS = 5 * 60;

// A preset time in the schedule options, in seconds since the epoch.
export type SendLaterOption = {
    key:
        | "today_nine_am"
        | "today_four_pm"
        | "tomorrow_nine_am"
        | "tomorrow_four_pm"
        | "monday_nine_am";
    text: string;
    timestamp: number;
};

// Today's, tomorrow's and next Monday's preset times, each a group
// of the schedule options. As the web app's get_filtered_send_opts,
// today's times show only while they are far enough ahead, and
// Monday's only on Fridays and Saturdays.
export function send_later_options(now: Date, twenty_four_hour_time: boolean): SendLaterOption[][] {
    const at = (days_ahead: number, hour: number): number =>
        new Date(now.getFullYear(), now.getMonth(), now.getDate() + days_ahead, hour).getTime() /
        1000;
    const time = (timestamp: number): string =>
        intl.formatTime(new Date(timestamp * 1000), time_format_options(twenty_four_hour_time));
    const option = (
        key: SendLaterOption["key"],
        days_ahead: number,
        hour: number,
        day: "today" | "tomorrow" | "monday",
    ): SendLaterOption => {
        const timestamp = at(days_ahead, hour);
        const values = {time: time(timestamp)};
        const text =
            day === "today"
                ? $t({defaultMessage: "Today at {time}"}, values)
                : day === "tomorrow"
                  ? $t({defaultMessage: "Tomorrow at {time}"}, values)
                  : $t({defaultMessage: "Monday at {time}"}, values);
        return {key, text, timestamp};
    };

    const minutes_into_day = now.getHours() * 60 + now.getMinutes();
    const delay_minutes = MINIMUM_SCHEDULED_MESSAGE_DELAY_SECONDS / 60;
    const today: SendLaterOption[] = [];
    if (minutes_into_day < 9 * 60 - delay_minutes) {
        today.push(option("today_nine_am", 0, 9, "today"));
    }
    if (minutes_into_day < 16 * 60 - delay_minutes) {
        today.push(option("today_four_pm", 0, 16, "today"));
    }
    const tomorrow = [
        option("tomorrow_nine_am", 1, 9, "tomorrow"),
        option("tomorrow_four_pm", 1, 16, "tomorrow"),
    ];
    // Days count from Sunday, 0; next Monday is 8 days on from
    // Sunday, less today's day.
    const day = now.getDay();
    const monday = day >= 5 ? [option("monday_nine_am", 8 - day, 9, "monday")] : [];
    return [today, tomorrow, monday].filter((group) => group.length > 0);
}

// When a message is to be sent, such as "Dec 1, 2026 at 4:00 PM", as
// the web app's get_full_datetime(time, "time").
export function format_send_at_time(timestamp: number, twenty_four_hour_time: boolean): string {
    const time = new Date(timestamp * 1000);
    return $t(
        {defaultMessage: "{date} at {time}"},
        {
            date: intl.formatDate(time, {day: "numeric", month: "short", year: "numeric"}),
            time: intl.formatTime(time, time_format_options(twenty_four_hour_time)),
        },
    );
}

// The scheduled messages, the next one to be sent first.
export function sorted_scheduled_messages(
    state: Pick<AppState, "scheduled_messages">,
): ScheduledMessage[] {
    return Object.values(state.scheduled_messages).toSorted(
        (a, b) =>
            a.scheduled_delivery_timestamp - b.scheduled_delivery_timestamp ||
            a.scheduled_message_id - b.scheduled_message_id,
    );
}

// The scheduled messages to the conversation a topic or direct
// message narrow shows, including those that failed to send, so that
// the user notices them.
export function scheduled_messages_for_narrow(
    state: Pick<AppState, "scheduled_messages">,
    narrow: Narrow,
): ScheduledMessage[] {
    return sorted_scheduled_messages(state).filter((scheduled_message) => {
        if (narrow.kind === "topic") {
            return (
                scheduled_message.type === "stream" &&
                scheduled_message.stream_id === narrow.channel_id &&
                scheduled_message.topic.toLowerCase() === narrow.topic.toLowerCase()
            );
        }
        if (narrow.kind === "dm") {
            return (
                scheduled_message.type === "private" &&
                same_ids(scheduled_message.user_ids, narrow.user_ids)
            );
        }
        return false;
    });
}

// The conversation a scheduled message goes to.
export function scheduled_message_recipient(scheduled_message: ScheduledMessage): MessageRecipient {
    return scheduled_message.type === "stream"
        ? {kind: "channel", channel_id: scheduled_message.stream_id, topic: scheduled_message.topic}
        : {kind: "dm", user_ids: scheduled_message.user_ids};
}

// The narrow of that conversation.
export function scheduled_message_narrow(scheduled_message: ScheduledMessage): Narrow {
    return scheduled_message.type === "stream"
        ? {kind: "topic", channel_id: scheduled_message.stream_id, topic: scheduled_message.topic}
        : {kind: "dm", user_ids: scheduled_message.user_ids};
}

// How the compose box opens to a scheduled message, as the web app's
// open_scheduled_message_in_compose, which leaves out the people the
// user cannot access.
export function scheduled_message_compose_options(
    scheduled_message: ScheduledMessage,
    state: Pick<AppState, "users">,
): ComposeStartOptions {
    if (scheduled_message.type === "stream") {
        return {
            message_type: "channel",
            trigger: "scheduled_message",
            channel_id: scheduled_message.stream_id,
            topic: scheduled_message.topic,
            content: scheduled_message.content,
        };
    }
    return {
        message_type: "dm",
        trigger: "scheduled_message",
        user_ids: scheduled_message.user_ids.filter(
            (user_id) => state.users[user_id] !== undefined,
        ),
        content: scheduled_message.content,
        keep_composebox_empty: true,
    };
}
