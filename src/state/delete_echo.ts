// Shows the deletion of a message before the server's event confirms
// it.

import {note_dm_conversation} from "./dm_conversations.ts";
import {apply_events} from "./events.ts";
import {insert_sorted} from "./messages.ts";
import type {AppState} from "./types.ts";
import {add_unread, set_unread_mention, unread_entry} from "./unread.ts";

export type DeleteEcho = {
    // Puts the message back.
    undo: (draft: AppState) => void;
    // The direct message conversation, by pm_lookup_key_from_user_ids(), that
    // has no other known message, to look for on the server.
    emptied_dm_conversation: string | undefined;
};

export function echo_delete(draft: AppState, message_id: number): DeleteEcho | undefined {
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
    const recent_dm_conversations = {...draft.recent_dm_conversations};
    const effects = apply_events(draft, [
        {
            id: -1,
            type: "delete_message",
            message_type: message.type,
            message_ids: [message_id],
        },
    ]);

    const [emptied_dm_conversation] = effects.emptied_dm_conversations;
    const undo = (current: AppState): void => {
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
        const latest_dm_id =
            emptied_dm_conversation === undefined
                ? undefined
                : recent_dm_conversations[emptied_dm_conversation];
        if (latest_dm_id !== undefined && copy.type === "private") {
            note_dm_conversation(current, copy.recipient_ids, latest_dm_id);
        }
    };
    return {undo, emptied_dm_conversation};
}
