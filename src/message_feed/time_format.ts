// Dates and times in the message feed, following zulip/zulip's
// web/src/timerender.ts. Formats come from Intl in the user's
// locale.

import {$t, intl} from "../i18n.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

function start_of_day(date: Date): number {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

// How many calendar days `earlier` is before `later`: 0 for the
// same day, 1 for the day before, and so on.
export function calendar_days_between(earlier: Date, later: Date): number {
    // Rounding absorbs the hour lost or gained at daylight saving
    // changes.
    return Math.round((start_of_day(later) - start_of_day(earlier)) / DAY_MS);
}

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
    } else if (time.getFullYear() !== now.getFullYear() || display_year) {
        text = intl.formatDate(time, {day: "numeric", month: "short", year: "numeric"});
    } else {
        text = intl.formatDate(time, {day: "numeric", month: "short"});
    }
    return {text, title};
}

// As timerender.get_format_options_for_type's "time": the hour and
// minute, in 24-hour or 12-hour time as the user's
// twenty_four_hour_time setting says.
export function time_format_options(twenty_four_hour_time: boolean): Intl.DateTimeFormatOptions {
    return twenty_four_hour_time
        ? {hourCycle: "h23", hour: "2-digit", minute: "2-digit"}
        : {hourCycle: "h12", hour: "numeric", minute: "2-digit"};
}

// The time beside a message, such as "1:30 PM" or "13:30".
export function format_message_time(timestamp: number, twenty_four_hour_time: boolean): string {
    return intl.formatTime(new Date(timestamp * 1000), time_format_options(twenty_four_hour_time));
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
