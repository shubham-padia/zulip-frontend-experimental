// What the "Scroll to" popover of a recipient header's date offers,
// adapted from zulip/zulip's web/src/popover_menus_data.ts
// get_scroll_to_date_suggestions and web/src/message_list_data.ts
// find_date_anchor_message_id (Apache-2.0). Days are calendar days
// in the browser's time zone, as the feed's dates are.

import {intl} from "../i18n.ts";

// At most this many dates are suggested.
const MAX_SUGGESTED_DATES = 4;
// When picking a date near each slice boundary, search this many
// positions in each direction for a better choice.
const SEARCH_RADIUS = 2;

const DAY_MS = 24 * 60 * 60 * 1000;

// A message, by what the popover needs of it.
export type TimedMessage = {id: number; timestamp: number};

// A suggested date, and the narrow's first loaded message on it,
// where the feed opens.
export type DateSuggestion = {label: string; message_id: number};

type DateGroup = {
    date_key: string;
    first: TimedMessage;
    preceding_quiet_days: number;
    message_count: number;
};

function date_key(timestamp: number): string {
    const date = new Date(timestamp * 1000);
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

function local_midnight(timestamp: number): number {
    const date = new Date(timestamp * 1000);
    return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

// "February 12" for the current year, "February 12, 2025" for older
// years, as Zulip's long_dayofyear formats.
function date_label(timestamp: number, now: Date): string {
    const date = new Date(timestamp * 1000);
    return intl.formatDate(date, {
        month: "long",
        day: "numeric",
        ...(date.getFullYear() !== now.getFullYear() && {year: "numeric"}),
    });
}

// Messages by calendar day, with the days of silence before each
// day and the number of messages on it. The messages are in order.
function date_groups(messages: readonly TimedMessage[]): DateGroup[] {
    const groups: DateGroup[] = [];
    let current: DateGroup | undefined;
    for (const message of messages) {
        const key = date_key(message.timestamp);
        if (current?.date_key !== key) {
            const preceding_quiet_days =
                current === undefined
                    ? 0
                    : Math.round(
                          (local_midnight(message.timestamp) -
                              local_midnight(current.first.timestamp)) /
                              DAY_MS,
                      );
            current = {date_key: key, first: message, preceding_quiet_days, message_count: 0};
            groups.push(current);
        }
        current.message_count += 1;
    }
    return groups;
}

function closest_index(cumulative: readonly number[], target: number): number {
    let best = 0;
    for (const [index, count] of cumulative.entries()) {
        if (Math.abs(count - target) < Math.abs(cumulative[best]! - target)) {
            best = index;
        }
    }
    return best;
}

// Up to MAX_SUGGESTED_DATES dates of the loaded messages, leaving out
// today and the clicked date. With more dates than that, the message
// volume is cut in equal slices, and near each cut the date after
// the longest silence is picked, where a conversation started again.
export function scroll_to_date_suggestions(
    messages: readonly TimedMessage[],
    clicked_timestamp: number,
    now: Date,
): DateSuggestion[] {
    const today_key = date_key(now.getTime() / 1000);
    const clicked_key = date_key(clicked_timestamp);
    const groups = date_groups(messages).filter(
        (group) => group.date_key !== today_key && group.date_key !== clicked_key,
    );
    const suggestion = (group: DateGroup): DateSuggestion => ({
        label: date_label(group.first.timestamp, now),
        message_id: group.first.id,
    });
    if (groups.length <= MAX_SUGGESTED_DATES) {
        return groups.map((group) => suggestion(group));
    }

    const cumulative: number[] = [];
    let total = 0;
    for (const group of groups) {
        total += group.message_count;
        cumulative.push(total);
    }
    const selected = new Set<number>();
    for (let slice = 1; slice <= MAX_SUGGESTED_DATES; slice += 1) {
        const nearest = closest_index(cumulative, (total * slice) / (MAX_SUGGESTED_DATES + 1));
        let best = nearest;
        // A date already picked loses to any other.
        let longest_silence = selected.has(nearest) ? -1 : groups[nearest]!.preceding_quiet_days;
        const start = Math.max(0, nearest - SEARCH_RADIUS);
        const end = Math.min(groups.length - 1, nearest + SEARCH_RADIUS);
        for (let index = start; index <= end; index += 1) {
            if (!selected.has(index) && groups[index]!.preceding_quiet_days > longest_silence) {
                best = index;
                longest_silence = groups[index]!.preceding_quiet_days;
            }
        }
        selected.add(best);
    }
    return [...selected].toSorted((a, b) => a - b).map((index) => suggestion(groups[index]!));
}

// The loaded message the feed opens at for a time: the first one at
// or after it. Undefined when the loaded messages may not have it,
// and the server must be asked.
export function loaded_message_at(
    messages: readonly TimedMessage[],
    edges: {found_oldest: boolean; found_newest: boolean},
    timestamp: number,
): number | undefined {
    const first = messages[0];
    const last = messages.at(-1);
    if (first === undefined || last === undefined) {
        return undefined;
    }
    if (timestamp < first.timestamp && edges.found_oldest) {
        return first.id;
    }
    if (timestamp > last.timestamp) {
        return edges.found_newest ? last.id : undefined;
    }
    if (!edges.found_oldest && timestamp <= first.timestamp) {
        return undefined;
    }
    return messages.find((message) => message.timestamp >= timestamp)?.id;
}
