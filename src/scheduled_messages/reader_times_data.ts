// Who will read a message that is about to be scheduled, and what time
// it will be for them.

import type {ComposeRecipient} from "../compose/compose_recipient.ts";
import {intl} from "../i18n.ts";
import {sorted_other_user_ids} from "../people.ts";
import {is_listable} from "../right_sidebar/buddy_data.ts";
import {narrow_key} from "../state/narrow_key.ts";
import type {AppState, User} from "../state/types.ts";

// More would push the button out of a small window.
const MAX_READERS = 5;

// The others in a direct message, or those who wrote the last loaded
// messages of a topic, the latest first. Leaves out those who didn't
// tell their time zone.
export function message_readers(
    recipient: ComposeRecipient,
    state: Pick<AppState, "users" | "muted_users" | "current_user_id" | "narrows" | "messages">,
): User[] {
    let user_ids: number[];
    if (recipient.kind === "dm") {
        user_ids = sorted_other_user_ids(recipient.user_ids, state.current_user_id);
    } else if (recipient.channel_id === undefined) {
        return [];
    } else {
        const key = narrow_key({
            kind: "topic",
            channel_id: recipient.channel_id,
            topic: recipient.topic,
        });
        const sender_ids = (state.narrows[key]?.message_ids ?? [])
            .map((message_id) => state.messages[message_id]?.sender_id)
            .filter((sender_id) => sender_id !== undefined);
        user_ids = [...new Set(sender_ids.toReversed())];
    }
    return user_ids
        .filter((user_id) => user_id !== state.current_user_id)
        .map((user_id) => state.users[user_id])
        .filter((user): user is User => is_listable(state, user) && user.timezone !== "")
        .slice(0, MAX_READERS);
}

export type ReaderTime = {
    // With the day of the week, where it is another day for them.
    text: string;
    period: "day" | "late_evening" | "night";
};

// Undefined for a time zone that the browser doesn't know.
export function reader_time(
    time_zone: string,
    time: Date,
    twenty_four_hour_time: boolean,
): ReaderTime | undefined {
    try {
        const hour = Number(
            new Intl.DateTimeFormat("en", {
                hour: "numeric",
                hourCycle: "h23",
                timeZone: time_zone,
            }).format(time),
        );
        const day = new Intl.DateTimeFormat("en", {dateStyle: "short", timeZone: time_zone});
        const own_day = new Intl.DateTimeFormat("en", {dateStyle: "short"});
        const text = new Intl.DateTimeFormat(intl.locale, {
            ...(day.format(time) !== own_day.format(time) && {weekday: "short"}),
            hour: "numeric",
            minute: "2-digit",
            hour12: !twenty_four_hour_time,
            timeZone: time_zone,
        }).format(time);
        return {text, period: hour < 7 ? "night" : hour >= 21 ? "late_evening" : "day"};
    } catch {
        return undefined;
    }
}
