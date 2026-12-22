// What the reminders view and a message's reminders show, as
// zulip/zulip's web/src/message_reminder.ts and
// reminders_overlay_ui.ts (Apache-2.0).

import {REMINDERS_FEATURE_LEVEL, REMINDER_NOTE_FEATURE_LEVEL} from "../api/reminders.ts";
import type {AppState, Reminder} from "../state/types.ts";
import {create_kept_value} from "../views/view_position.ts";

// Whether the server keeps reminders the client can list and
// delete. An older server could create them, but not show them
// again, so the client offers none.
export function reminders_supported(state: Pick<AppState, "realm">): boolean {
    return state.realm.zulip_feature_level >= REMINDERS_FEATURE_LEVEL;
}

export function reminder_notes_supported(state: Pick<AppState, "realm">): boolean {
    return state.realm.zulip_feature_level >= REMINDER_NOTE_FEATURE_LEVEL;
}

function by_delivery_time(a: Reminder, b: Reminder): number {
    return (
        a.scheduled_delivery_timestamp - b.scheduled_delivery_timestamp ||
        a.reminder_id - b.reminder_id
    );
}

// The reminders, the next one to be sent first.
export function sorted_reminders(state: Pick<AppState, "reminders">): Reminder[] {
    return Object.values(state.reminders).toSorted(by_delivery_time);
}

// The reminders about a message, the next one first.
export function reminders_for_message(
    state: Pick<AppState, "reminders">,
    message_id: number,
): Reminder[] {
    return sorted_reminders(state).filter(
        (reminder) => reminder.reminder_target_message_id === message_id,
    );
}

// The reminder whose link on a message opens the reminders view, which
// focuses it.
export const reminder_to_show = create_kept_value<number | undefined>(undefined);
