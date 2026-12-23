// Calendar arithmetic, in the browser's time zone.

import {$t, intl} from "./i18n.ts";

export const DAY_MS = 24 * 60 * 60 * 1000;

function start_of_day(date: Date): number {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function is_same_day(a: Date, b: Date): boolean {
    return start_of_day(a) === start_of_day(b);
}

export function two_digits(value: number): string {
    return String(value).padStart(2, "0");
}

// A date such as "2026-12-31", as in the value of a date field and in
// the search operator date:.
export function format_iso_date(date: Date): string {
    const year = String(date.getFullYear()).padStart(4, "0");
    return `${year}-${two_digits(date.getMonth() + 1)}-${two_digits(date.getDate())}`;
}

// How many calendar days `earlier` is before `later`: 0 for the
// same day, 1 for the day before, and so on.
export function calendar_days_between(earlier: Date, later: Date): number {
    // Rounding absorbs the hour lost or gained at daylight saving
    // changes.
    return Math.round((start_of_day(later) - start_of_day(earlier)) / DAY_MS);
}

function day_of_year_options(date: Date, now: Date): Intl.DateTimeFormatOptions {
    return {
        day: "numeric",
        month: "short",
        ...(date.getFullYear() !== now.getFullYear() && {year: "numeric"}),
    };
}

// "Jul 27", or "Jul 27, 2016" in another year than now's.
export function format_day_of_year(
    date: Date,
    now: Date,
    month: "short" | "long" = "short",
): string {
    return intl.formatDate(date, {...day_of_year_options(date, now), month});
}

// As timerender.get_format_options_for_type's "time": the hour and
// minute, in 24-hour or 12-hour time as the user's
// twenty_four_hour_time setting says.
export function time_format_options(twenty_four_hour_time: boolean): Intl.DateTimeFormatOptions {
    return twenty_four_hour_time
        ? {hourCycle: "h23", hour: "2-digit", minute: "2-digit"}
        : {hourCycle: "h12", hour: "numeric", minute: "2-digit"};
}

// "Jul 27, 1:30 PM", with the year in another year than now's.
export function absolute_time(
    timestamp: number,
    now: Date,
    twenty_four_hour_time: boolean,
): string {
    const date = new Date(timestamp * 1000);
    return intl.formatDate(date, {
        ...day_of_year_options(date, now),
        ...time_format_options(twenty_four_hour_time),
    });
}

// "Just now", "5 minutes ago", "Yesterday", "12 days ago" or a date,
// as the web app's timerender.relative_time_string_from_date, which
// has a short form of the minutes for narrow places.
export function relative_time_string(
    timestamp: number,
    now: Date,
    minutes_format: "long" | "short" = "long",
): string {
    const date = new Date(timestamp * 1000);
    const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
    if (minutes <= 2) {
        return $t({defaultMessage: "Just now"});
    }
    if (minutes < 60) {
        return minutes_format === "short"
            ? $t({defaultMessage: "{minutes} min ago"}, {minutes})
            : $t({defaultMessage: "{minutes} minutes ago"}, {minutes});
    }
    const hours = Math.floor(minutes / 60);
    if (hours < 24) {
        return hours === 1
            ? $t({defaultMessage: "An hour ago"})
            : $t({defaultMessage: "{hours} hours ago"}, {hours});
    }
    const days_old = calendar_days_between(date, now);
    if (days_old === 1) {
        return $t({defaultMessage: "Yesterday"});
    }
    if (days_old < 90) {
        return $t({defaultMessage: "{days_old} days ago"}, {days_old});
    }
    return format_day_of_year(date, now);
}
