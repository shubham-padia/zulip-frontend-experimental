// Times of a day as text that people type, such as "2:30 PM".

import {time_format_options} from "../dates.ts";
import {intl} from "../i18n.ts";

function format_options(twenty_four_hour_time: boolean): Intl.DateTimeFormatOptions {
    // People type these digits in every language.
    return {...time_format_options(twenty_four_hour_time), numberingSystem: "latn"};
}

export function format_time_text(time: Date, twenty_four_hour_time: boolean): string {
    return intl.formatDate(time, format_options(twenty_four_hour_time));
}

// Languages write different spaces, such as in Spanish "a. m.", which
// people don't type.
function without_spaces(text: string): string {
    return text.replaceAll(/\s/g, "").toLowerCase();
}

function time_parts(hour: number): Intl.DateTimeFormatPart[] {
    return intl.formatDateToParts(new Date(2026, 0, 1, hour), format_options(false));
}

// What the language calls the half of the day that the hour is in,
// such as "PM".
function day_period(hour: number): string {
    return without_spaces(time_parts(hour).find((part) => part.type === "dayPeriod")?.value ?? "");
}

// What the language writes right after the minutes, such as "ч." for
// "o'clock" in Bulgarian.
function after_minutes(): string {
    const parts = time_parts(9);
    const next = parts[parts.findIndex((part) => part.type === "minute") + 1];
    return next?.type === "literal" ? without_spaces(next.value) : "";
}

// The hour and minute that a text such as "2", "230", "2:30", "14:30"
// or "2:30 pm" names, or undefined if it names none. In 12-hour time,
// an hour from 1 to 6 without AM or PM is in the afternoon.
export function parse_time_text(
    text: string,
    twenty_four_hour_time: boolean,
): {hours: number; minutes: number} | undefined {
    let digits = without_spaces(text);
    let half: "am" | "pm" | undefined;
    for (const [name, period] of [
        [day_period(9), "am"],
        [day_period(21), "pm"],
        ["a.m.", "am"],
        ["p.m.", "pm"],
        ["am", "am"],
        ["pm", "pm"],
        ["a", "am"],
        ["p", "pm"],
    ] as const) {
        if (name !== "" && (digits.startsWith(name) || digits.endsWith(name))) {
            half = period;
            digits = digits.replace(name, "");
            break;
        }
    }
    const suffix = after_minutes();
    if (suffix !== "" && digits.endsWith(suffix)) {
        digits = digits.slice(0, -suffix.length);
    }
    const match = /^(\d{1,2})(?:[:.]?(\d{2}))?$/.exec(digits);
    if (match === null) {
        return undefined;
    }
    const hours = Number(match[1]);
    const minutes = Number(match[2] ?? 0);
    if (hours > 23 || minutes > 59 || (half !== undefined && (hours < 1 || hours > 12))) {
        return undefined;
    }
    if (half !== undefined) {
        return {hours: (hours % 12) + (half === "pm" ? 12 : 0), minutes};
    }
    return {
        hours: !twenty_four_hour_time && hours >= 1 && hours <= 6 ? hours + 12 : hours,
        minutes,
    };
}
