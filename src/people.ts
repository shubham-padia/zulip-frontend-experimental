// The names of the people in a direct message conversation, and
// matching people by search text, as in zulip/zulip's
// web/src/people.ts (Apache-2.0).

import {$t, intl} from "./i18n.ts";
import {is_user_muted} from "./muted_users.ts";
import type {AppState, User} from "./state/types.ts";

type PeopleState = Pick<AppState, "users" | "current_user_id" | "muted_user_ids">;

// Whether these are the participants of the current user's
// conversation with themselves.
export function is_conversation_with_self(
    user_ids: readonly number[],
    state: PeopleState,
): boolean {
    return user_ids.length > 0 && user_ids.every((user_id) => user_id === state.current_user_id);
}

export function find_welcome_bot(state: Pick<AppState, "users">): User | undefined {
    return Object.values(state.users).find((user) => user.email === "welcome-bot@zulip.com");
}

// As people.get_display_full_name: a user's name as messages and
// reactions show it, hiding muted users and marking guests when the
// organization asks for it.
export function get_display_full_name(
    user_id: number,
    state: Pick<AppState, "users" | "muted_user_ids" | "realm">,
): string {
    const user = state.users[user_id];
    const is_guest = user?.is_guest === true && state.realm.realm_enable_guest_user_indicator;
    if (is_user_muted(state, user_id)) {
        return is_guest
            ? $t({defaultMessage: "Muted user (guest)"})
            : $t({defaultMessage: "Muted user"});
    }
    if (user === undefined) {
        return $t({defaultMessage: "Unknown user"});
    }
    return is_guest
        ? $t({defaultMessage: "{name} (guest)"}, {name: user.full_name})
        : user.full_name;
}

// As people.get_recipients: the names of the other participants,
// sorted, or the current user's own name in a conversation with
// themselves. Format them with intl.formatList, as Zulip's
// people.format_recipients does. Muted users are "Muted user",
// except where the user picks recipients, such as in compose.
export function get_recipient_names(
    user_ids: readonly number[],
    state: PeopleState,
    options: {show_muted_names?: boolean} = {},
): string[] {
    const others = user_ids.filter((user_id) => user_id !== state.current_user_id);
    const ids = others.length > 0 ? others : [state.current_user_id];
    return ids
        .map((user_id) =>
            options.show_muted_names !== true && is_user_muted(state, user_id)
                ? $t({defaultMessage: "Muted user"})
                : (state.users[user_id]?.full_name ?? $t({defaultMessage: "Unknown user"})),
        )
        .toSorted(new Intl.Collator(intl.locale).compare);
}

// As typeahead.remove_diacritics.
function remove_diacritics(text: string): string {
    return text.normalize("NFKD").replaceAll(/\p{M}/gu, "");
}

// As people.dm_matches_search_string: whether a direct message
// conversation with these users matches search text, such as the
// left sidebar's filter.
export function dm_matches_search_string(users: readonly User[], search_text: string): boolean {
    const matcher = build_person_matcher(search_text.trim().toLowerCase());
    return users.some((user) => matcher(user));
}

// As people.build_termlet_matcher: a lower-case word matches a user
// whose name has a word starting with it. Diacritics in names are
// ignored unless the word has some.
function build_termlet_matcher(termlet: string): (user: User) => boolean {
    const should_remove_diacritics = remove_diacritics(termlet) === termlet;
    return (user) => {
        const full_name = should_remove_diacritics
            ? remove_diacritics(user.full_name)
            : user.full_name;
        return full_name
            .toLowerCase()
            .split(" ")
            .some((name) => name.startsWith(termlet));
    };
}

// As people.build_person_matcher: a user whose id is the query,
// whose visible email starts with it, or whose name matches each of
// its words.
function build_person_matcher(query: string): (user: User) => boolean {
    const termlet_matchers = query.split(/\s+/).map((termlet) => build_termlet_matcher(termlet));
    return (user) =>
        String(user.user_id) === query ||
        (user.delivery_email ?? user.email).toLowerCase().startsWith(query) ||
        termlet_matchers.every((matcher) => matcher(user));
}

// As people.filter_people_by_search_terms: a matcher for search text
// of terms separated by "," or "|", which matches users who match any
// of them.
export function build_people_matcher(search_text: string): (user: User) => boolean {
    const matchers = search_text
        .toLowerCase()
        .split(/[,|]+/)
        .map((term) => build_person_matcher(term.trim()));
    return (user) => matchers.some((matcher) => matcher(user));
}
