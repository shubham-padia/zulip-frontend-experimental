// Users' statuses, as zulip/zulip's web/src/user_status.ts
// (Apache-2.0).

import type {ServerUserStatus} from "../api/register.ts";

import type {AppState} from "./types.ts";

// Applies a user's status, or the fields an event changed. An empty
// text or emoji name clears it.
export function set_user_status(draft: AppState, user_id: number, status: ServerUserStatus): void {
    if (status.status_text !== undefined) {
        if (status.status_text === "") {
            Reflect.deleteProperty(draft.user_status_texts, user_id);
        } else {
            draft.user_status_texts[user_id] = status.status_text;
        }
    }
    if (status.emoji_name !== undefined) {
        if (status.emoji_name === "") {
            Reflect.deleteProperty(draft.user_status_emoji, user_id);
        } else {
            draft.user_status_emoji[user_id] = {
                emoji_name: status.emoji_name,
                emoji_code: status.emoji_code ?? "",
                reaction_type: status.reaction_type ?? "unicode_emoji",
            };
        }
    }
}
