// Recent direct message conversations, as in zulip/zulip's
// web/src/pm_conversations.ts (Apache-2.0).

import type {AppState} from "./types.ts";

// A conversation's key: the ids of the other participants, sorted and
// joined by commas, or "" for the conversation with oneself.
export function dm_conversation_key(user_ids: readonly number[], current_user_id: number): string {
    return user_ids
        .filter((user_id) => user_id !== current_user_id)
        .toSorted((a, b) => a - b)
        .join(",");
}

export function note_dm_conversation(
    draft: AppState,
    user_ids: readonly number[],
    message_id: number,
): void {
    const key = dm_conversation_key(user_ids, draft.current_user_id);
    const max_message_id = draft.recent_dm_conversations[key];
    if (max_message_id === undefined || max_message_id < message_id) {
        draft.recent_dm_conversations[key] = message_id;
    }
}
