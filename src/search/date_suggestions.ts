// The date: suggestions of the search bar, as zulip/zulip's
// web/src/date_util.ts get_matching_default_date_suggestions makes
// them (Apache-2.0): today, yesterday, the day before, a week ago
// and a month ago, or the dates a half-typed "yyyy-mm-dd" can be.

import {parse_date_operand} from "../narrow_terms.ts";

function pad(value: number, length: number): string {
    return String(value).padStart(length, "0");
}

export function format_date_operand(date: Date): string {
    return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`;
}

function days_before(date: Date, days: number): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() - days);
}

// As date-fns subMonths: the same day a month back, or the last day
// of that month when it is shorter.
function a_month_before(date: Date): Date {
    const last_day = new Date(date.getFullYear(), date.getMonth(), 0).getDate();
    return new Date(date.getFullYear(), date.getMonth() - 1, Math.min(date.getDate(), last_day));
}

type DefaultDate = {date: Date; search_pill_value: string};

function default_dates(now: Date): DefaultDate[] {
    const day_before_yesterday = days_before(now, 2);
    return [
        {date: now, search_pill_value: "today"},
        {date: days_before(now, 1), search_pill_value: "yesterday"},
        {
            date: day_before_yesterday,
            search_pill_value: format_date_operand(day_before_yesterday),
        },
        {date: days_before(now, 7), search_pill_value: "a week ago"},
        {date: a_month_before(now), search_pill_value: "a month ago"},
    ];
}

// As the web app's common.phrase_match.
function phrase_match(query: string, phrase: string): boolean {
    return ` ${phrase.toLowerCase()}`.includes(` ${query.toLowerCase()}`);
}

// The date a half-typed operand can be, matched to the target date
// while it can: "2026-1" with a target of 2026-12-03 is 2026-12-03,
// and "2026-0" is 2026-01-01. Undefined if the result is no valid
// date.
export function try_match_operand_with_date(operand: string, target: Date): Date | undefined {
    const cleaned = operand.replace(/-+$/, "");
    if (cleaned.length === 0) {
        return undefined;
    }
    const [year_part = "", month_part = "", day_part = ""] = cleaned.split("-", 3);
    const [target_year = "", target_month = "", target_day = ""] = format_date_operand(
        target,
    ).split("-", 3);
    let still_matching = true;

    function final_segment(
        kind: "year" | "month" | "day",
        part: string,
        target_part: string,
    ): string {
        if (part.length === 0) {
            return kind === "year" || still_matching ? target_part : "01";
        }
        if (still_matching && target_part.startsWith(part)) {
            return target_part;
        }
        still_matching = false;
        if (kind === "year") {
            return part.padEnd(4, "0");
        }
        // "0" for a month or day cannot become "00".
        return part === "0" ? "01" : part.padEnd(2, "0");
    }

    const year = final_segment("year", year_part, target_year);
    const month = final_segment("month", month_part, target_month);
    const day = final_segment("day", day_part, target_day);
    return parse_date_operand(`${year}-${month}-${day}`);
}

export function get_matching_default_date_suggestions(
    operand: string,
    now: Date = new Date(),
): string[] {
    const defaults = default_dates(now);
    if (operand === "") {
        return defaults.map(({date}) => `date:${format_date_operand(date)}`);
    }
    const dates = new Set<string>();
    const by_name = new Set<string>();
    for (const {date} of defaults) {
        const parsed = try_match_operand_with_date(operand, date);
        if (parsed !== undefined) {
            dates.add(`date:${format_date_operand(parsed)}`);
            continue;
        }
        // Not a date: it can be the start of a name, such as "yes"
        // for yesterday.
        for (const candidate of defaults) {
            if (phrase_match(operand, candidate.search_pill_value)) {
                by_name.add(`date:${format_date_operand(candidate.date)}`);
            }
        }
    }
    return [...dates, ...by_name];
}

function same_day(a: Date, b: Date): boolean {
    return (
        a.getFullYear() === b.getFullYear() &&
        a.getMonth() === b.getMonth() &&
        a.getDate() === b.getDate()
    );
}

export type DatePillName = "today" | "yesterday" | "a_week_ago" | "a_month_ago";

// As the web app's get_search_pill_value: the name a date pill shows
// for a default date. The day before yesterday has none, and shows
// the date.
export function date_pill_name(operand: string, now: Date = new Date()): DatePillName | undefined {
    const date = parse_date_operand(operand);
    if (date === undefined) {
        return undefined;
    }
    if (same_day(date, now)) {
        return "today";
    }
    if (same_day(date, days_before(now, 1))) {
        return "yesterday";
    }
    if (same_day(date, days_before(now, 2))) {
        return undefined;
    }
    if (same_day(date, a_month_before(now))) {
        return "a_month_ago";
    }
    if (same_day(date, days_before(now, 7))) {
        return "a_week_ago";
    }
    return undefined;
}
