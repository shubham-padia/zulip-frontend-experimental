// Shows the deletion of a message before the server's event confirms
// it.

import {apply_events} from "./events.ts";
import {insert_sorted} from "./messages.ts";
import type {AppState} from "./types.ts";
import {add_unread, set_unread_mention, unread_entry} from "./unread.ts";

// Removes the message, and returns what puts it back.
export function echo_delete(
    draft: AppState,
    message_id: number,
): ((draft: AppState) => void) | undefined {
    const message = draft.messages[message_id];
    if (message === undefined) {
        return undefined;
    }
    const copy = {...message};
    const narrow_keys = Object.entries(draft.narrows)
        .filter(([, narrow]) => narrow.message_ids.includes(message_id))
        .map(([key]) => key);
    const unread = unread_entry(draft, message_id);
    const was_unread = draft.unread_message_ids[message_id] !== undefined;
    // With no place, the topic's newest message is left for the
    // server's event to look up.
    apply_events(draft, [
        {
            id: -1,
            type: "delete_message",
            message_type: message.type,
            message_ids: [message_id],
        },
    ]);

    return (current) => {
        current.messages[message_id] = copy;
        for (const key of narrow_keys) {
            const narrow = current.narrows[key];
            if (narrow !== undefined) {
                insert_sorted(narrow.message_ids, message_id);
            }
        }
        if (copy.is_starred) {
            apply_events(current, [
                {
                    id: -1,
                    type: "update_message_flags",
                    op: "add",
                    flag: "starred",
                    messages: [message_id],
                    all: false,
                },
            ]);
        }
        if (was_unread) {
            add_unread(current, message_id, unread.place);
            set_unread_mention(current, message_id, unread.is_mentioned);
        }
    };
}
