// Recent direct message conversations, as in zulip/zulip's
// web/src/pm_conversations.ts (Apache-2.0).

import {pm_lookup_key_from_user_ids, user_ids_string_to_ids_array} from "../people.ts";

import {narrow_key} from "./narrow_key.ts";
import type {AppState} from "./types.ts";

// Whether a message of the conversation is loaded, or being sent.
export function has_loaded_dm(
    state: Pick<AppState, "messages" | "current_user_id">,
    key: string,
): boolean {
    return Object.values(state.messages).some(
        (message) =>
            message.type === "private" &&
            pm_lookup_key_from_user_ids(message.recipient_ids, state.current_user_id) === key,
    );
}

export function note_dm_conversation(
    draft: AppState,
    user_ids: readonly number[],
    message_id: number,
): void {
    const key = pm_lookup_key_from_user_ids(user_ids, draft.current_user_id);
    const max_message_id = draft.recent_dm_conversations[key];
    if (max_message_id === undefined || max_message_id < message_id) {
        draft.recent_dm_conversations[key] = message_id;
    }
}

// As message_util.get_direct_message_permission_hints: whether the
// client knows that there are no messages in a conversation. It does
// once the conversation's feed has loaded without any.
export function is_known_empty_dm(
    user_ids: readonly number[],
    state: Pick<AppState, "recent_dm_conversations" | "narrows" | "current_user_id">,
): boolean {
    const key = pm_lookup_key_from_user_ids(user_ids, state.current_user_id);
    if (state.recent_dm_conversations[key] !== undefined) {
        return false;
    }
    const others = user_ids_string_to_ids_array(key);
    const messages = state.narrows[narrow_key({kind: "dm", user_ids: others})];
    return messages?.found_newest === true && messages.message_ids.length === 0;
}
