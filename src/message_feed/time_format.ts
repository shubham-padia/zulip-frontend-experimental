// Dates and times in the message feed, following zulip/zulip's
// web/src/timerender.ts. Formats come from Intl in the user's
// locale.

import {
    calendar_days_between,
    format_day_of_year,
    is_same_day,
    time_format_options,
} from "../dates.ts";
import {$t, intl} from "../i18n.ts";
import {time_zone_with_utc_offset} from "../rendered_markdown/postprocess_content.ts";

export type RecipientDate = {
    text: string;
    // The full date, for a tooltip.
    title: string;
};

// The date on a recipient header: "Today", "Yesterday", "Jul 27",
// or "Jul 27, 2016" for another year or when the year changed
// since the previous header.
export function format_recipient_date(
    timestamp: number,
    now: Date,
    display_year: boolean,
): RecipientDate {
    const time = new Date(timestamp * 1000);
    const title = intl.formatDate(time, {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
    });
    const days_old = calendar_days_between(time, now);
    let text;
    if (days_old === 0) {
        text = $t({defaultMessage: "Today"});
    } else if (days_old === 1) {
        text = $t({defaultMessage: "Yesterday"});
    } else if (display_year) {
        text = intl.formatDate(time, {day: "numeric", month: "short", year: "numeric"});
    } else {
        text = format_day_of_year(time, now);
    }
    return {text, title};
}

// The day a conversation began, written out: "Today", "Yesterday",
// "Wednesday, July 27", or "Wednesday, July 27, 2016" for another year.
export function format_first_date(timestamp: number, now: Date): RecipientDate {
    const time = new Date(timestamp * 1000);
    const {text, title} = format_recipient_date(timestamp, now, false);
    if (calendar_days_between(time, now) <= 1) {
        return {text, title};
    }
    if (time.getFullYear() !== now.getFullYear()) {
        return {text: title, title};
    }
    return {
        text: intl.formatDate(time, {weekday: "long", month: "long", day: "numeric"}),
        title,
    };
}

// The time beside a message, such as "1:30 PM" or "13:30".
export function format_message_time(timestamp: number, twenty_four_hour_time: boolean): string {
    return intl.formatTime(new Date(timestamp * 1000), time_format_options(twenty_four_hour_time));
}

// When a message was sent, in as little room as it takes: the time of
// today's, the day of the week for the last six days, or the date.
export function format_compact_time(
    timestamp: number,
    now: Date,
    twenty_four_hour_time: boolean,
): string {
    const time = new Date(timestamp * 1000);
    const days_old = calendar_days_between(time, now);
    if (days_old <= 0) {
        return format_message_time(timestamp, twenty_four_hour_time);
    }
    if (days_old < 7) {
        return intl.formatDate(time, {weekday: "short"});
    }
    return format_day_of_year(time, now);
}

// The time of a message that another one quotes, with its date unless
// both are from the same day.
export function format_quoted_time(
    timestamp: number,
    quoting_timestamp: number | undefined,
    twenty_four_hour_time: boolean,
): string {
    const time = new Date(timestamp * 1000);
    if (quoting_timestamp !== undefined && is_same_day(time, new Date(quoting_timestamp * 1000))) {
        return format_message_time(timestamp, twenty_four_hour_time);
    }
    return intl.formatDate(time, {
        day: "numeric",
        month: "short",
        ...time_format_options(twenty_four_hour_time),
    });
}

// The same as format_message_time without "AM" or "PM", such as "1:30".
export function format_short_message_time(
    timestamp: number,
    twenty_four_hour_time: boolean,
): string {
    return intl
        .formatTimeToParts(new Date(timestamp * 1000), time_format_options(twenty_four_hour_time))
        .filter((part) => part.type !== "dayPeriod")
        .map((part) => part.value)
        .join("")
        .trim();
}

// The full date and time, such as "Wednesday, July 27, 2016 at
// 1:30 PM", for tooltips.
export function format_full_time(timestamp: number, twenty_four_hour_time: boolean): string {
    return intl.formatDate(new Date(timestamp * 1000), {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
        ...time_format_options(twenty_four_hour_time),
    });
}

// Exactly when something was sent or saved, as the web app's
// timerender.get_full_datetime_clarification: "7/27/2026 at 1:05:42 PM
// IST (UTC+05:30)".
export function format_exact_time(timestamp: number, twenty_four_hour_time: boolean): string {
    const time = new Date(timestamp * 1000);
    const time_of_day = intl.formatTime(time, {
        ...time_format_options(twenty_four_hour_time),
        second: "2-digit",
    });
    return $t(
        {defaultMessage: "{date} at {time}"},
        {
            date: intl.formatDate(time),
            time: `${time_of_day} ${time_zone_with_utc_offset(time)}`,
        },
    );
}
