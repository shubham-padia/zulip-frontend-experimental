// The people a direct message conversation's recipient header names.

import {$t, intl} from "../i18n.ts";
import {is_user_muted} from "../muted_users.ts";
import {is_conversation_with_self} from "../people.ts";
import type {AppState} from "../state/types.ts";

export type DirectMessageRecipient = {
    name: string;
    is_bot: boolean;
    is_guest: boolean;
};

// The other participants, sorted by name. A guest is marked where the
// organization asks for it, and a muted user not at all.
export function direct_message_recipients(
    recipient_ids: readonly number[],
    state: AppState,
): DirectMessageRecipient[] {
    const collator = new Intl.Collator(intl.locale);
    return recipient_ids
        .filter((user_id) => user_id !== state.current_user_id)
        .map((user_id) => {
            const is_muted = is_user_muted(state, user_id);
            const user = is_muted ? undefined : state.users[user_id];
            return {
                name: is_muted
                    ? $t({defaultMessage: "Muted user"})
                    : (user?.full_name ?? $t({defaultMessage: "Unknown user"})),
                is_bot: user?.is_bot === true,
                is_guest: user?.is_guest === true && state.realm.realm_enable_guest_user_indicator,
            };
        })
        .toSorted((a, b) => collator.compare(a.name, b.name));
}

// The header's text, such as "You and Iago".
export function direct_message_label(recipient_ids: readonly number[], state: AppState): string {
    if (is_conversation_with_self(recipient_ids, state)) {
        return $t({defaultMessage: "Messages with yourself"});
    }
    const recipients = direct_message_recipients(recipient_ids, state)
        .map(({name, is_guest}) =>
            is_guest ? `${name}\u{A0}${$t({defaultMessage: "(guest)"})}` : name,
        )
        .join(", ");
    return $t({defaultMessage: "You and {recipients}"}, {recipients});
}
