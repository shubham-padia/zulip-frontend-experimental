// Which people, user groups and wildcard mentions a typeahead offers
// for a query. Ported from zulip/zulip's web/src/composebox_typeahead.ts,
// typeahead_helper.ts and message_util.ts (Apache-2.0).

import {snapshot} from "solid-js";

import {$t} from "../i18n.ts";
import {is_known_empty_dm} from "../state/dm_conversations.ts";
import {can_mention_many_users} from "../state/permissions.ts";
import type {AppState, CustomProfileField, User, UserGroup} from "../state/types.ts";
import {
    get_all_realm_user_groups,
    get_realm_user_groups,
    get_recursive_group_members,
    get_user_ids_in_setting_group,
    is_group_larger_than,
    is_user_in_setting_group,
} from "../state/user_groups.ts";
import {topic_key} from "../topics.ts";
import {remove_diacritics} from "../util.ts";

import type {BroadcastItem, GroupItem, PersonItem, Recency, UserItem} from "./people_ranking.ts";
import {MAX_ITEMS, group_matching_names, sort_recipients} from "./people_ranking.ts";
import {
    clean_query_lowercase,
    query_matches_string_in_order,
    query_matches_string_in_order_assume_canonicalized,
} from "./typeahead.ts";

export type SuggestionState = Pick<
    AppState,
    | "users"
    | "user_groups"
    | "messages"
    | "current_user_id"
    | "muted_users"
    | "realm"
    | "channel_subscribers"
    | "channels"
    | "recent_dm_conversations"
    | "narrows"
    | "custom_profile_fields"
>;

// The web app does not offer groups larger than this as direct
// message recipients.
export const MAX_GROUP_SIZE_FOR_DM = 20;

// The web app counts a channel or topic as large above this many
// subscribers or participants.
export const WILDCARD_MENTION_THRESHOLD = 15;

// The wildcard mentions a message can use, as the web app's
// broadcast_mentions. A direct message offers @all and @everyone. A
// channel message offers every wildcard, but in a channel of more
// than 15 subscribers only @topic, and in a topic of more than 15
// participants none, unless the user may mention many users.
export function broadcast_mentions(
    state: SuggestionState,
    target: {is_dm: boolean; stream_id: number | undefined; topic: string | undefined},
    recency: Recency,
): BroadcastItem[] {
    let names: string[] = [];
    if (target.is_dm) {
        names = ["all", "everyone"];
    } else if (stream_wildcard_mention_allowed(state, target.stream_id)) {
        names = ["all", "everyone", "stream", "channel", "topic"];
    } else if (
        target.stream_id !== undefined &&
        topic_wildcard_mention_allowed(state, target.stream_id, target.topic ?? "", recency)
    ) {
        names = ["topic"];
    }
    return names.map((name, idx) => ({type: "broadcast", name, idx}));
}

// As the web app's peer_data.get_subscriber_count: the count the
// server sends, or the loaded subscribers.
export function get_subscriber_count(
    state: Pick<SuggestionState, "channels" | "channel_subscribers">,
    stream_id: number,
): number {
    const count = state.channels[stream_id]?.subscriber_count;
    if (count !== undefined) {
        return count;
    }
    const subscribed = state.channel_subscribers[stream_id]?.subscribed ?? {};
    return Object.values(subscribed).filter(Boolean).length;
}

function is_large_channel(state: SuggestionState, stream_id: number | undefined): boolean {
    return (
        stream_id !== undefined &&
        get_subscriber_count(state, stream_id) > WILDCARD_MENTION_THRESHOLD
    );
}

export function stream_wildcard_mention_allowed(
    state: SuggestionState,
    stream_id: number | undefined,
): boolean {
    return !is_large_channel(state, stream_id) || can_mention_many_users(state);
}

function topic_wildcard_mention_allowed(
    state: SuggestionState,
    stream_id: number,
    topic: string,
    recency: Recency,
): boolean {
    return !is_large_topic(state, stream_id, topic, recency) || can_mention_many_users(state);
}

// The topic's participants are those who sent to it or reacted to
// its messages, among the loaded messages.
function is_large_topic(
    state: SuggestionState,
    stream_id: number,
    topic: string,
    recency: Recency,
): boolean {
    const participant_ids = new Set<number>();
    const message_ids = recency.topic_message_ids.get(topic_key(stream_id, topic)) ?? [];
    for (const message_id of message_ids) {
        const message = state.messages[message_id];
        if (message === undefined) {
            continue;
        }
        participant_ids.add(message.sender_id);
        for (const reaction of message.reactions) {
            participant_ids.add(reaction.user_id);
        }
        if (participant_ids.size > WILDCARD_MENTION_THRESHOLD) {
            return true;
        }
    }
    return false;
}

// The hint next to a wildcard mention in the typeahead.
export function broadcast_description(item: BroadcastItem, is_dm: boolean): string {
    if (is_dm) {
        return $t({defaultMessage: "Notify recipients"});
    }
    if (item.name === "topic") {
        return $t({defaultMessage: "Notify participants in this conversation"});
    }
    return $t({defaultMessage: "Notify all channel subscribers"});
}

// Whether a query matches one of the profile fields that the
// organization uses to find people.
function query_matches_profile_field(
    query: string,
    user: User,
    fields: readonly CustomProfileField[],
): boolean {
    return fields.some((field) => {
        const value = user.profile_data[field.id]?.value;
        return (
            field.use_for_user_matching &&
            value !== undefined &&
            query_matches_string_in_order(remove_diacritics(query), value, " ", true)
        );
    });
}

export function query_matches_full_name(query: string, user: User, match_prefix = false): boolean {
    return query_matches_string_in_order_assume_canonicalized(
        remove_diacritics(query.toLowerCase()),
        remove_diacritics(user.full_name).toLowerCase(),
        " ",
        match_prefix,
    );
}

// As the web app, a user whose email the user can see also matches by
// it.
export function query_matches_email(query: string, user: User): boolean {
    return (
        user.delivery_email !== null &&
        query_matches_string_in_order(remove_diacritics(query), user.delivery_email, " ", true)
    );
}

// Profile fields are for suggestions of whom to mention.
export function query_matches_person(
    query: string,
    item: PersonItem,
    match_prefix = false,
    profile_fields: readonly CustomProfileField[] = [],
): boolean {
    if (item.type === "broadcast") {
        return query_matches_string_in_order(query, item.name, " ", true);
    }
    return (
        query_matches_full_name(query, item.user, match_prefix) ||
        query_matches_profile_field(query, item.user, profile_fields) ||
        query_matches_email(query, item.user)
    );
}

export function query_matches_group_name(query: string, group: UserGroup): boolean {
    const stripped_query = remove_diacritics(query.toLowerCase());
    return group_matching_names(group).some((name) =>
        query_matches_string_in_order_assume_canonicalized(
            stripped_query,
            remove_diacritics(name.toLowerCase()),
            "",
        ),
    );
}

// Groups the current user may mention: those that are not system
// groups or deactivated, and whose can_mention_group holds the user.
export function get_user_groups_allowed_to_mention(state: SuggestionState): UserGroup[] {
    return get_realm_user_groups(state).filter((group) =>
        is_user_in_setting_group(group.can_mention_group, state.current_user_id, state),
    );
}

// Groups offered as direct message recipients: those small enough
// to message together.
export function get_user_groups_for_dm(state: SuggestionState): UserGroup[] {
    return get_all_realm_user_groups(state).filter((group) => {
        if (is_group_larger_than(group, MAX_GROUP_SIZE_FOR_DM, state)) {
            return false;
        }
        // Some guests do not see everyone.
        return [...get_recursive_group_members(group, state)].every(
            (user_id) => state.users[user_id] !== undefined,
        );
    });
}

// A check of whether the user may send a direct message to the
// recipients plus a candidate, or undefined when the user may message
// anyone.
export function make_check_message_permission_for_dm_candidate(
    recipient_ids: readonly number[],
    state: SuggestionState,
): ((candidate_user_id: number) => boolean) | undefined {
    const {current_user_id, realm} = state;
    const is_bot = (user_id: number): boolean => state.users[user_id]?.is_bot === true;
    const current_user_can_initiate = is_user_in_setting_group(
        realm.realm_direct_message_initiator_group,
        current_user_id,
        state,
    );
    const current_user_has_permission = is_user_in_setting_group(
        realm.realm_direct_message_permission_group,
        current_user_id,
        state,
    );
    if (current_user_can_initiate && current_user_has_permission) {
        return undefined;
    }
    const recipient_has_permission = recipient_ids.some(
        (user_id) =>
            !is_bot(user_id) &&
            user_id !== current_user_id &&
            is_user_in_setting_group(realm.realm_direct_message_permission_group, user_id, state),
    );
    if (current_user_can_initiate && recipient_has_permission) {
        return undefined;
    }
    const all_recipients_are_bots = recipient_ids.every(
        (user_id) => is_bot(user_id) || user_id === current_user_id,
    );
    const permission_user_ids = get_user_ids_in_setting_group(
        realm.realm_direct_message_permission_group,
        state,
    );
    return (candidate_user_id) =>
        (all_recipients_are_bots && is_bot(candidate_user_id)) ||
        ((current_user_has_permission ||
            recipient_has_permission ||
            permission_user_ids.has(candidate_user_id)) &&
            (current_user_can_initiate ||
                !is_known_empty_dm([...recipient_ids, candidate_user_id], state)));
}

// The people of the loaded messages: their senders and the
// participants of direct messages. The web app prefers them, as
// people who are active in the user's conversations.
function get_message_people(state: SuggestionState, recency: Recency): User[] {
    const people: User[] = [];
    for (const user_id of recency.message_user_ids) {
        const user = state.users[user_id];
        if (user?.is_active === true) {
            people.push(user);
        }
    }
    return people;
}

// The user a query of the form "Full Name|42" names.
function get_from_unique_full_name(query: string, state: SuggestionState): User | undefined {
    const parts = query.split("|");
    if (parts.length !== 2) {
        return undefined;
    }
    const user_id = Number(parts[1]!.trim());
    return Number.isSafeInteger(user_id) ? state.users[user_id] : undefined;
}

export type PersonSuggestionOptions = {
    // Whether to offer wildcard mentions, and which.
    want_broadcast: boolean;
    is_dm: boolean;
    // Which groups to offer: those the user may mention, every
    // group for a silent mention, or groups to message.
    groups: "mention" | "silent_mention" | "dm";
    stream_id: number | undefined;
    topic: string | undefined;
    recency: Recency;
    // Whether to find people by the profile fields that the
    // organization uses for that.
    match_profile_fields?: boolean;
    // People who are suggested wherever they match, even where MAX_ITEMS
    // others match better. They come after those then.
    always_suggested_user_ids?: ReadonlySet<number>;
    // Users already chosen, who are not offered again.
    exclude_user_ids?: readonly number[];
    // The chosen direct message recipients, to offer only people the
    // user may message with them.
    dm_permission_recipient_ids?: readonly number[];
};

export function get_person_suggestions(
    raw_query: string,
    state: SuggestionState,
    options: PersonSuggestionOptions,
): (PersonItem | GroupItem)[] {
    const query = clean_query_lowercase(raw_query);
    const groups = {
        mention: get_user_groups_allowed_to_mention,
        silent_mention: get_all_realm_user_groups,
        dm: get_user_groups_for_dm,
    }[options.groups](state);
    const filtered_groups: GroupItem[] = groups
        .filter((group) => query_matches_group_name(query, group))
        .map((group) => ({type: "user_group", group}));
    const context = {
        recency: options.recency,
        stream_id: options.stream_id,
        topic: options.topic,
        subscribed:
            options.stream_id === undefined
                ? undefined
                : // Plain, as ranking reads it for everyone who matches.
                  snapshot(state.channel_subscribers[options.stream_id]?.subscribed),
    };

    const unique_user = get_from_unique_full_name(query, state);
    if (unique_user !== undefined) {
        const user_item: UserItem = {type: "user", user: unique_user};
        return sort_recipients({
            users: [user_item],
            query,
            context,
            groups: filtered_groups,
            state,
        });
    }

    const excluded = new Set([
        ...Object.keys(state.muted_users).map(Number),
        ...(options.exclude_user_ids ?? []),
    ]);
    const check_dm_permission =
        options.dm_permission_recipient_ids === undefined
            ? undefined
            : make_check_message_permission_for_dm_candidate(
                  options.dm_permission_recipient_ids,
                  state,
              );
    const profile_fields = options.match_profile_fields === true ? state.custom_profile_fields : [];
    const filter = (persons: User[]): PersonItem[] => {
        const items: PersonItem[] = persons
            .filter((user) => !excluded.has(user.user_id))
            .map((user) => ({type: "user", user}));
        if (options.want_broadcast) {
            items.push(
                ...broadcast_mentions(
                    state,
                    {is_dm: options.is_dm, stream_id: options.stream_id, topic: options.topic},
                    options.recency,
                ),
            );
        }
        return items.filter(
            (item) =>
                query_matches_person(query, item, false, profile_fields) &&
                (item.type !== "user" ||
                    check_dm_permission === undefined ||
                    check_dm_permission(item.user.user_id)),
        );
    };

    // Searching only the people of the loaded messages is cheaper in
    // large organizations, and finds the people the user most likely
    // wants.
    let filtered_persons = filter(get_message_people(state, options.recency));
    if (filtered_persons.length < MAX_ITEMS) {
        filtered_persons = filter(Object.values(state.users).filter((user) => user.is_active));
    }
    const suggestions = sort_recipients({
        users: filtered_persons,
        query,
        context,
        groups: filtered_groups,
        state,
    });
    const {always_suggested_user_ids} = options;
    if (always_suggested_user_ids === undefined || suggestions.length < MAX_ITEMS) {
        return suggestions;
    }
    const suggested_user_ids = new Set(
        suggestions.map((item) => (item.type === "user" ? item.user.user_id : undefined)),
    );
    const left_out = filter(
        [...always_suggested_user_ids]
            .filter((user_id) => !suggested_user_ids.has(user_id))
            .map((user_id) => state.users[user_id])
            .filter((user) => user !== undefined)
            .filter((user) => user.is_active),
    ).filter((item) => item.type === "user");
    return [...suggestions, ...sort_recipients({users: left_out, query, context, state})];
}
