// The time left to edit a message, as zulip/zulip's message_edit.ts
// (Apache-2.0) counts it down in the edit form.

import {$t} from "../i18n.ts";

// As Zulip, the form gives the user at least this long, which the
// server allows for with its own buffer.
const MIN_SECONDS_TO_EDIT = 10;

// The whole seconds left to edit a message sent at message_timestamp
// (in seconds), at now_ms, or undefined when the organization sets
// no time limit.
export function edit_seconds_left(
    message_timestamp: number,
    limit_seconds: number | null,
    now_ms: number,
): number | undefined {
    if (limit_seconds === null || limit_seconds === 0) {
        return undefined;
    }
    const seconds_left = limit_seconds + (message_timestamp - now_ms / 1000);
    return Math.floor(Math.max(seconds_left, MIN_SECONDS_TO_EDIT));
}

// As Zulip's timer_text: days and hours, or hours and minutes, or
// minutes while a minute is left, then seconds in steps of five, then
// each second.
export function edit_timer_text(seconds_left: number): string {
    if (seconds_left <= 0) {
        return $t({defaultMessage: "Time's up!"});
    }
    const days = Math.floor(seconds_left / 86400);
    const hours = Math.floor(seconds_left / 3600);
    const minutes = Math.floor(seconds_left / 60);
    if (days >= 1) {
        const remaining_hours = hours % 24;
        return remaining_hours === 0
            ? $t({defaultMessage: "{days, plural, one {# day} other {# days}} to edit"}, {days})
            : $t(
                  {
                      defaultMessage:
                          "{days, plural, one {# day} other {# days}} and {hours} hr to edit",
                  },
                  {days, hours: remaining_hours.toString()},
              );
    }
    if (hours >= 1) {
        const remaining_minutes = minutes % 60;
        return remaining_minutes === 0
            ? $t({defaultMessage: "{hours} hr to edit"}, {hours: hours.toString()})
            : $t(
                  {defaultMessage: "{hours} hr and {minutes} min to edit"},
                  {hours: hours.toString(), minutes: remaining_minutes.toString()},
              );
    }
    if (minutes >= 1) {
        return $t({defaultMessage: "{minutes} min to edit"}, {minutes: minutes.toString()});
    }
    const seconds = seconds_left >= 10 ? seconds_left - (seconds_left % 5) : seconds_left;
    return $t({defaultMessage: "{seconds} sec to edit"}, {seconds: seconds.toString()});
}

// In the largest unit that says the limit exactly, as Zulip's
// get_edit_time_limit_tooltip.
export function edit_limit_tooltip(limit_seconds: number): string {
    const minutes = Math.floor(limit_seconds / 60);
    if (minutes === 0) {
        return $t(
            {
                defaultMessage:
                    "This organization is configured to restrict editing of message content to {N, plural, one {# second} other {# seconds}} after it is sent.",
            },
            {N: limit_seconds},
        );
    }
    if (minutes % (24 * 60) === 0) {
        return $t(
            {
                defaultMessage:
                    "This organization is configured to restrict editing of message content to {N, plural, one {# day} other {# days}} after it is sent.",
            },
            {N: minutes / (24 * 60)},
        );
    }
    if (minutes % 60 === 0) {
        return $t(
            {
                defaultMessage:
                    "This organization is configured to restrict editing of message content to {N, plural, one {# hour} other {# hours}} after it is sent.",
            },
            {N: minutes / 60},
        );
    }
    return $t(
        {
            defaultMessage:
                "This organization is configured to restrict editing of message content to {N, plural, one {# minute} other {# minutes}} after it is sent.",
        },
        {N: minutes},
    );
}
