// The names of the people in a direct message conversation, and
// matching people by search text, as in zulip/zulip's
// web/src/people.ts (Apache-2.0).

import {$t, intl} from "./i18n.ts";
import {is_user_muted} from "./muted_users.ts";
import {find_users_by_name} from "./state/find_by_name.ts";
import {plain_users} from "./state/plain_state.ts";
import type {AppState, User} from "./state/types.ts";
import {is_user_in_setting_group} from "./state/user_groups.ts";
import {lower_same, remove_diacritics, sorted_ids, strcmp} from "./util.ts";

type DisplayNameState = Pick<AppState, "users" | "muted_users" | "realm">;

type UsersState = Pick<AppState, "users">;

type PeopleState = DisplayNameState & Pick<AppState, "current_user_id">;

// How many of these are people, without bots and those deactivated.
export function count_people(user_ids: Iterable<number>, state: UsersState): number {
    let count = 0;
    for (const user_id of user_ids) {
        const user = state.users[user_id];
        if (user?.is_active === true && !user.is_bot) {
            count += 1;
        }
    }
    return count;
}

export function people_count_text(count: number): string {
    return $t({defaultMessage: "{count, plural, one {# person} other {# people}}"}, {count});
}

// Whether these are the participants of the current user's
// conversation with themselves.
export function is_conversation_with_self(
    user_ids: readonly number[],
    state: Pick<AppState, "current_user_id">,
): boolean {
    return user_ids.length > 0 && user_ids.every((user_id) => user_id === state.current_user_id);
}

// The participants other than the current user, or just the current
// user for a conversation with themselves.
export function sorted_other_user_ids(
    user_ids: readonly number[],
    current_user_id: number,
): number[] {
    const others = user_ids.filter((user_id) => user_id !== current_user_id);
    return sorted_ids(others.length > 0 ? others : [current_user_id]);
}

// Names a direct message conversation by the ids of its participants.
// They may include the current user, who is only in the name of the
// conversation with themselves.
export function pm_lookup_key_from_user_ids(
    user_ids: readonly number[],
    current_user_id: number,
): string {
    return sorted_other_user_ids(user_ids, current_user_id).join(",");
}

export function user_ids_string_to_ids_array(user_ids_string: string): number[] {
    return user_ids_string.split(",").map(Number);
}

// Zulip looks up emails and names without regard to case.
export function get_by_email(email: string, state: UsersState): User | undefined {
    return Object.values(plain_users(state)).find(
        (user) =>
            lower_same(user.email, email) ||
            (user.delivery_email !== null && lower_same(user.delivery_email, email)),
    );
}

export function is_duplicate_full_name(full_name: string, state: UsersState): boolean {
    return find_users_by_name(state, full_name).length > 1;
}

// Undefined for a name that several users have.
export function get_user_id_from_name(full_name: string, state: UsersState): number | undefined {
    const users = find_users_by_name(state, full_name);
    return users.length === 1 ? users[0]!.user_id : undefined;
}

const wildcard_mentions = new Set(["all", "everyone", "stream", "channel", "topic"]);

export function full_name_matches_wildcard_mention(full_name: string): boolean {
    return wildcard_mentions.has(full_name);
}

// The mention syntax for a user or wildcard, with the user's id when
// another user has the same name, or the name is a wildcard's.
// Picking the "stream" wildcard inserts "channel", its new name.
export function get_mention_syntax(
    full_name: string,
    user_id: number | undefined,
    silent: boolean,
    state: UsersState,
): string {
    const is_wildcard = full_name_matches_wildcard_mention(full_name);
    const name =
        is_wildcard && user_id === undefined && full_name === "stream" ? "channel" : full_name;
    const id_part =
        user_id !== undefined && (is_wildcard || is_duplicate_full_name(full_name, state))
            ? `|${user_id}`
            : "";
    return `${silent ? "@_**" : "@**"}${name}${id_part}**`;
}

// As people.is_valid_user_id: whether the user exists. The server
// leaves out the data of users that the current user, such as a
// guest, may not see, but every user is in a system group.
export function is_valid_user_id(
    user_id: number,
    state: Pick<AppState, "users" | "user_groups">,
): boolean {
    return (
        state.users[user_id] !== undefined ||
        Object.values(state.user_groups).some(
            (group) => group.is_system_group && group.members.includes(user_id),
        )
    );
}

export function find_welcome_bot(state: Pick<AppState, "users">): User | undefined {
    return Object.values(plain_users(state)).find((user) => user.email === "welcome-bot@zulip.com");
}

// Marks a guest's name when the organization asks for it.
export function mark_guest_name(name: string, user_id: number, state: DisplayNameState): string {
    return state.users[user_id]?.is_guest === true && state.realm.realm_enable_guest_user_indicator
        ? $t({defaultMessage: "{name} (guest)"}, {name})
        : name;
}

// As people.get_display_full_name: a user's name as messages and
// reactions show it, hiding muted users and marking guests when the
// organization asks for it.
export function get_display_full_name(
    user_id: number,
    state: DisplayNameState,
    options: {show_muted_names?: boolean} = {},
): string {
    const user = state.users[user_id];
    const is_guest = user?.is_guest === true && state.realm.realm_enable_guest_user_indicator;
    if (options.show_muted_names !== true && is_user_muted(state, user_id)) {
        return is_guest
            ? $t({defaultMessage: "Muted user (guest)"})
            : $t({defaultMessage: "Muted user"});
    }
    if (user === undefined) {
        return $t({defaultMessage: "Unknown user"});
    }
    return mark_guest_name(user.full_name, user_id, state);
}

export type Recipient = {user_id: number; name: string};

// As people.get_recipients: the other participants, sorted by name,
// or the current user in a conversation with themselves. Muted users
// are "Muted user", except where the user picks recipients, such as
// in compose.
export function get_recipients(
    user_ids: readonly number[],
    state: PeopleState,
    options: {show_muted_names?: boolean} = {},
): Recipient[] {
    const others = user_ids.filter((user_id) => user_id !== state.current_user_id);
    const ids = others.length > 0 ? others : [state.current_user_id];
    return ids
        .map((user_id) => ({user_id, name: get_display_full_name(user_id, state, options)}))
        .toSorted((a, b) => strcmp(a.name, b.name));
}

// Only their names. Format them with intl.formatList, as Zulip's
// people.format_recipients does.
export function get_recipient_names(
    user_ids: readonly number[],
    state: PeopleState,
    options: {show_muted_names?: boolean} = {},
): string[] {
    return get_recipients(user_ids, state, options).map((recipient) => recipient.name);
}

// The recipients of a direct message that the user has not sent yet,
// such as "You and Iago".
export function unsent_dm_label(user_ids: readonly number[], state: PeopleState): string {
    if (is_conversation_with_self(user_ids, state)) {
        return $t({defaultMessage: "You"});
    }
    const recipients = intl.formatList(get_recipient_names(user_ids, state), {
        style: "long",
        type: "unit",
    });
    return $t({defaultMessage: "You and {recipients}"}, {recipients});
}

// As people.dm_matches_search_string: whether a direct message
// conversation with these users matches search text, such as the
// left sidebar's filter.
export function dm_matches_search_string(users: readonly User[], search_text: string): boolean {
    const matcher = build_person_matcher(search_text);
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
export function build_person_matcher(search_text: string): (user: User) => boolean {
    const query = search_text.trim().toLowerCase();
    const termlet_matchers = query.split(/\s+/).map((termlet) => build_termlet_matcher(termlet));
    return (user) =>
        String(user.user_id) === query ||
        get_visible_email(user).toLowerCase().startsWith(query) ||
        termlet_matchers.every((matcher) => matcher(user));
}

// As people.filter_people_by_search_terms: a matcher for search text
// of terms separated by "," or "|", which matches users who match any
// of them.
export function build_people_matcher(search_text: string): (user: User) => boolean {
    const matchers = search_text.split(/[,|]+/).map((term) => build_person_matcher(term));
    return (user) => matchers.some((matcher) => matcher(user));
}

// Whether the organization lets the current user send direct messages
// to user_ids. Unless the user is in its
// direct_message_permission_group, the conversation needs another
// person who is, while conversations of only bots and the user are
// always allowed.
export function user_can_direct_message(
    user_ids: readonly number[],
    state: Pick<AppState, "realm" | "users" | "user_groups" | "current_user_id">,
): boolean {
    const setting = state.realm.realm_direct_message_permission_group;
    if (is_user_in_setting_group(setting, state.current_user_id, state)) {
        return true;
    }
    const humans = user_ids.filter(
        (user_id) => user_id !== state.current_user_id && state.users[user_id]?.is_bot !== true,
    );
    return (
        humans.length === 0 ||
        humans.some((user_id) => is_user_in_setting_group(setting, user_id, state))
    );
}

// The email address to show for a user: the real one, if the user
// may see it.
export function get_visible_email(user: Pick<User, "delivery_email" | "email">): string {
    // The email is "" for someone who has none.
    return user.delivery_email === null || user.delivery_email === ""
        ? user.email
        : user.delivery_email;
}

// Without an avatar URL, the server's /avatar/{user_id} redirects to the avatar.
export function small_avatar_url_for_person(user: Pick<User, "user_id" | "avatar_url">): string {
    return user.avatar_url ?? `/avatar/${user.user_id}`;
}

export function small_avatar_url_for_user_id(user_id: number, state: UsersState): string {
    return state.users[user_id]?.avatar_url ?? `/avatar/${user_id}`;
}
