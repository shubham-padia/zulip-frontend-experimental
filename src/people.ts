// The names of the people in a direct message conversation, as in
// zulip/zulip's web/src/people.ts (Apache-2.0).

import {$t, intl} from "./i18n.ts";
import type {AppState} from "./state/types.ts";

type PeopleState = Pick<AppState, "users" | "current_user_id">;

// Whether these are the participants of the current user's
// conversation with themselves.
export function is_conversation_with_self(
    user_ids: readonly number[],
    state: PeopleState,
): boolean {
    return user_ids.length > 0 && user_ids.every((user_id) => user_id === state.current_user_id);
}

// As people.get_recipients: the names of the other participants,
// sorted, or the current user's own name in a conversation with
// themselves. Format them with intl.formatList, as Zulip's
// people.format_recipients does. A user the client does not know is one the current
// user cannot access, whom Zulip calls "Unknown user".
export function get_recipient_names(user_ids: readonly number[], state: PeopleState): string[] {
    const others = user_ids.filter((user_id) => user_id !== state.current_user_id);
    const ids = others.length > 0 ? others : [state.current_user_id];
    return ids
        .map((user_id) => state.users[user_id]?.full_name ?? $t({defaultMessage: "Unknown user"}))
        .toSorted(new Intl.Collator(intl.locale).compare);
}
