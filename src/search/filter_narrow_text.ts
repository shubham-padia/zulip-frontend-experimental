// Titles for filter narrows, such as "is:starred" or a search, as
// zulip/zulip's Filter.get_title in web/src/filter.ts (Apache-2.0).

import {$t} from "../i18n.ts";
import type {NarrowCanonicalTerm} from "../narrow_terms.ts";
import {sorted_term_types} from "../narrow_terms.ts";
import {get_display_full_name} from "../people.ts";
import {is_current_user_guest} from "../state/permissions.ts";
import type {AppState} from "../state/types.ts";

type TitleState = Pick<
    AppState,
    "users" | "current_user_id" | "is_spectator" | "realm" | "muted_user_ids"
>;

function only_sender(terms: readonly NarrowCanonicalTerm[]): number | undefined {
    const [term] = terms;
    return terms.length === 1 && term?.operator === "sender" && !term.negated
        ? term.operand
        : undefined;
}

// A title for the narrows the web app names, such as "Starred
// messages"; undefined for a search, which the search bar describes.
export function filter_title(
    terms: readonly NarrowCanonicalTerm[],
    state: TitleState,
): string | undefined {
    const sender_id = only_sender(terms);
    if (sender_id !== undefined) {
        const sender = state.users[sender_id];
        if (sender === undefined) {
            return $t({defaultMessage: "Messages sent by unknown user"});
        }
        if (sender_id === state.current_user_id) {
            return $t({defaultMessage: "Messages sent by you"});
        }
        return $t(
            {defaultMessage: "Messages sent by {sender}"},
            {sender: get_display_full_name(sender_id, state, {show_muted_names: true})},
        );
    }
    const types = sorted_term_types(terms);
    if (types.length === 2 && types[0] === "sender" && types[1] === "has-reaction") {
        const sender = terms.find((term) => term.operator === "sender");
        if (sender?.operand === state.current_user_id) {
            return $t({defaultMessage: "Reactions"});
        }
    }
    if (types.length !== 1) {
        return undefined;
    }
    switch (types[0]) {
        case "in-all":
            return $t({defaultMessage: "All messages including muted channels"});
        case "channels-public":
            return state.is_spectator || is_current_user_guest(state)
                ? $t({defaultMessage: "Messages in all public channels that you can view"})
                : $t({defaultMessage: "Messages in all public channels"});
        case "channels-archived":
            return $t({defaultMessage: "Messages in your archived channels"});
        case "not-channels-archived":
            return $t({defaultMessage: "Messages not in archived channels"});
        case "channels-web-public":
            return $t({defaultMessage: "Messages in all web-public channels"});
        case "is-starred":
            return $t({defaultMessage: "Starred messages"});
        case "is-mentioned":
            return $t({defaultMessage: "Mentions"});
        case "is-dm":
            return $t({defaultMessage: "Direct message feed"});
        case "not-is-dm":
            return $t({defaultMessage: "Channel messages"});
        case "is-resolved":
            return $t({defaultMessage: "Resolved topics"});
        case "is-followed":
            return $t({defaultMessage: "Followed topics"});
        case "is-alerted":
            return $t({defaultMessage: "Alerted messages"});
        case "is-unread":
            return $t({defaultMessage: "Unread messages"});
    }
    return undefined;
}

// Whether the narrow is a search, which the search bar keeps showing,
// rather than a view of its own, as the web app's
// Filter.is_common_narrow. Unread and alerted messages are searches,
// though they have a title.
export function is_search_narrow(
    terms: readonly NarrowCanonicalTerm[],
    state: TitleState,
): boolean {
    const types = sorted_term_types(terms);
    return (
        filter_title(terms, state) === undefined ||
        (types.length === 1 && (types[0] === "is-unread" || types[0] === "is-alerted"))
    );
}

// The free text of a search, if any.
export function search_query(terms: readonly NarrowCanonicalTerm[]): string | undefined {
    const words = terms
        .filter((term) => term.operator === "search" && !term.negated)
        .map((term) => String(term.operand));
    return words.length > 0 ? words.join(" ") : undefined;
}
