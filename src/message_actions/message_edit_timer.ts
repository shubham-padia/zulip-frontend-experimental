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

// As Zulip's timer_text: minutes while a minute is left, then
// seconds in steps of five, then each second.
export function edit_timer_text(seconds_left: number): string {
    if (seconds_left <= 0) {
        return $t({defaultMessage: "Time's up!"});
    }
    const minutes = Math.floor(seconds_left / 60);
    if (minutes >= 1) {
        return $t({defaultMessage: "{minutes} min to edit"}, {minutes: minutes.toString()});
    }
    const seconds = seconds_left >= 10 ? seconds_left - (seconds_left % 5) : seconds_left;
    return $t({defaultMessage: "{seconds} sec to edit"}, {seconds: seconds.toString()});
}

export function edit_limit_tooltip(limit_seconds: number): string {
    return $t(
        {
            defaultMessage:
                "This organization is configured to restrict editing of message content to {minutes_to_edit} minutes after it is sent.",
        },
        {minutes_to_edit: Math.floor(limit_seconds / 60)},
    );
}
