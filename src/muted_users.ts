// What muting a user hides, as zulip/zulip's web/src/muted_users.ts,
// and the user mutes of web/src/filter.ts and
// web/src/message_list_data.ts (Apache-2.0).

import type {Narrow} from "./narrow_url.ts";
import type {AppState, Message} from "./state/types.ts";

type MutedUsersState = Pick<AppState, "current_user_id" | "muted_user_ids">;

export function is_user_muted(state: Pick<AppState, "muted_user_ids">, user_id: number): boolean {
    return state.muted_user_ids[user_id] === true;
}

// Whether every other participant of a direct message conversation
// is muted. The conversation with oneself has none.
export function all_others_muted(user_ids: readonly number[], state: MutedUsersState): boolean {
    const others = user_ids.filter((user_id) => user_id !== state.current_user_id);
    return others.length > 0 && others.every((user_id) => is_user_muted(state, user_id));
}

// As Filter.excludes_muted_users: a view leaves out direct messages
// with only muted users, unless it asks for a specific user's
// messages, or for starred, muted or not-in-home messages.
export function narrow_excludes_muted_users(narrow: Narrow): boolean {
    switch (narrow.kind) {
        case "starred":
        case "my_reactions":
        case "dm":
            return false;
        case "filter":
            return narrow.terms.every(
                (term) =>
                    !(
                        term.operator === "dm" ||
                        term.operator === "dm-including" ||
                        term.operator === "sender" ||
                        (term.operator === "is" &&
                            !term.negated &&
                            (term.operand === "starred" || term.operand === "muted")) ||
                        (term.operator === "in" && term.negated && term.operand === "home")
                    ),
            );
        default:
            return true;
    }
}

// As MessageListData.messages_filtered_for_user_mutes: whether a
// view that excludes muted users leaves this message out.
export function is_excluded_for_user_mutes(message: Message, state: MutedUsersState): boolean {
    return message.type === "private" && all_others_muted(message.recipient_ids, state);
}
