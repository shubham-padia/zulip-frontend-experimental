// What the scheduled messages view, the compose box's schedule
// options and its scheduled message notice show, as in zulip/zulip's
// web/src/scheduled_messages.ts, scheduled_messages_overlay_ui.ts and
// scheduled_messages_feed_ui.ts (Apache-2.0).

import type {ComposeStartOptions} from "../compose/compose_state.ts";
import {calendar_days_between, time_format_options} from "../dates.ts";
import {$t, intl} from "../i18n.ts";
import type {Narrow} from "../narrow_url.ts";
import type {AppState, MessageRecipient, ScheduledMessage} from "../state/types.ts";
import {array_compare, lower_same} from "../util.ts";

// The server sends a scheduled message no sooner than this.
export const MINIMUM_SCHEDULED_MESSAGE_DELAY_SECONDS = 5 * 60;

// A preset time in the schedule options.
export type SendLaterOption = {
    key:
        | "today_nine_am"
        | "today_four_pm"
        | "tomorrow_nine_am"
        | "tomorrow_four_pm"
        | "monday_nine_am";
    // In the words that people think in, such as "Tomorrow morning".
    name: string;
    // The exact day and time.
    when: string;
    // In seconds since the epoch.
    timestamp: number;
};

function day_and_time(day: string, time: Date, twenty_four_hour_time: boolean): string {
    return $t(
        {defaultMessage: "{day}, {time}"},
        {day, time: intl.formatTime(time, time_format_options(twenty_four_hour_time))},
    );
}

// When something is sent, as briefly as is clear, such as "tomorrow,
// 9:00 AM", "Friday, 2:30 PM" and "Jan 12, 2:30 PM", for the middle of
// a sentence.
export function format_send_later_time(
    time: Date,
    now: Date,
    twenty_four_hour_time: boolean,
): string {
    const days_ahead = calendar_days_between(now, time);
    const day =
        days_ahead <= 1
            ? intl.formatRelativeTime(days_ahead, "day", {numeric: "auto"})
            : days_ahead < 7
              ? intl.formatDate(time, {weekday: "long"})
              : intl.formatDate(time, {
                    day: "numeric",
                    month: "short",
                    ...(days_ahead >= 365 && {year: "numeric"}),
                });
    return day_and_time(day, time, twenty_four_hour_time);
}

// The web app's preset times, but mostly three: what is left of today,
// tomorrow morning and the next Monday morning. Tomorrow afternoon
// stands in for one that is missing. Today's times show only while they
// are far enough ahead.
export function get_filtered_send_opts(
    now: Date,
    twenty_four_hour_time: boolean,
): SendLaterOption[] {
    const at = (days_ahead: number, hour: number): Date =>
        new Date(now.getFullYear(), now.getMonth(), now.getDate() + days_ahead, hour);
    const option = (
        key: SendLaterOption["key"],
        name: string,
        day: string,
        time: Date,
    ): SendLaterOption => ({
        key,
        name,
        when: day_and_time(day, time, twenty_four_hour_time),
        timestamp: time.getTime() / 1000,
    });

    const today = $t({defaultMessage: "Today"});
    const tomorrow = intl.formatDate(at(1, 9), {weekday: "long"});
    // Days count from Sunday, 0.
    const monday_time = at(8 - now.getDay(), 9);
    // On Sundays, tomorrow is that Monday.
    const has_monday = now.getDay() !== 0;
    const minutes_into_day = now.getHours() * 60 + now.getMinutes();
    const delay_minutes = MINIMUM_SCHEDULED_MESSAGE_DELAY_SECONDS / 60;
    const is_ahead = (hour: number): boolean => minutes_into_day < hour * 60 - delay_minutes;

    const options: SendLaterOption[] = [];
    if (is_ahead(9)) {
        options.push(
            option("today_nine_am", $t({defaultMessage: "This morning"}), today, at(0, 9)),
        );
    }
    if (is_ahead(16)) {
        options.push(
            option("today_four_pm", $t({defaultMessage: "This afternoon"}), today, at(0, 16)),
        );
    }
    options.push(
        option("tomorrow_nine_am", $t({defaultMessage: "Tomorrow morning"}), tomorrow, at(1, 9)),
    );
    if (!is_ahead(16) || !has_monday) {
        options.push(
            option(
                "tomorrow_four_pm",
                $t({defaultMessage: "Tomorrow afternoon"}),
                tomorrow,
                at(1, 16),
            ),
        );
    }
    if (has_monday) {
        options.push(
            option(
                "monday_nine_am",
                $t({defaultMessage: "Monday morning"}),
                // The date, so that nobody wonders which Monday.
                intl.formatDate(monday_time, {day: "numeric", month: "long"}),
                monday_time,
            ),
        );
    }
    return options;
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
                lower_same(scheduled_message.topic, narrow.topic)
            );
        }
        if (narrow.kind === "dm") {
            return (
                scheduled_message.type === "private" &&
                array_compare(scheduled_message.user_ids, narrow.user_ids)
            );
        }
        return false;
    });
}

// The conversation a scheduled message goes to.
export function scheduled_message_narrow(scheduled_message: ScheduledMessage): Narrow {
    return scheduled_message.type === "stream"
        ? {kind: "topic", channel_id: scheduled_message.stream_id, topic: scheduled_message.topic}
        : {kind: "dm", user_ids: scheduled_message.user_ids};
}

// How the compose box opens to a scheduled message, as the web app's
// open_scheduled_message_in_compose, which leaves out the people the
// user cannot access.
export function scheduled_message_recipient(scheduled_message: ScheduledMessage): MessageRecipient {
    return scheduled_message.type === "stream"
        ? {
              kind: "channel",
              channel_id: scheduled_message.stream_id,
              topic: scheduled_message.topic,
          }
        : {kind: "dm", user_ids: scheduled_message.user_ids};
}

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
