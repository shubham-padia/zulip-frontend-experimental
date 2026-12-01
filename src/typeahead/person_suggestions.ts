// Which people, user groups and wildcard mentions a typeahead offers
// for a query. Ported from zulip/zulip's web/src/composebox_typeahead.ts,
// typeahead_helper.ts and message_util.ts (Apache-2.0).

import {$t} from "../i18n.ts";
import type {AppState, User, UserGroup} from "../state/types.ts";
import {
    get_all_realm_user_groups,
    get_recursive_group_members,
    get_user_ids_in_setting_group,
    is_user_in_setting_group,
} from "../state/user_groups.ts";

import type {BroadcastItem, GroupItem, PersonItem, Recency, UserItem} from "./people_ranking.ts";
import {MAX_ITEMS, group_matching_names, sort_recipients} from "./people_ranking.ts";
import {
    clean_query_lowercase,
    query_matches_string_in_order,
    query_matches_string_in_order_assume_canonicalized,
    remove_diacritics,
} from "./typeahead.ts";

export type SuggestionState = Pick<
    AppState,
    | "users"
    | "user_groups"
    | "messages"
    | "current_user_id"
    | "muted_user_ids"
    | "realm"
    | "channel_subscribers"
    | "channels"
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
): BroadcastItem[] {
    let names: string[] = [];
    if (target.is_dm) {
        names = ["all", "everyone"];
    } else if (stream_wildcard_mention_allowed(state, target.stream_id)) {
        names = ["all", "everyone", "stream", "channel", "topic"];
    } else if (topic_wildcard_mention_allowed(state, target.stream_id, target.topic ?? "")) {
        names = ["topic"];
    }
    return names.map((name, idx) => ({type: "broadcast", name, idx}));
}

export function can_mention_many_users(
    state: Pick<SuggestionState, "realm" | "current_user_id" | "user_groups">,
): boolean {
    return is_user_in_setting_group(
        state.realm.realm_can_mention_many_users_group,
        state.current_user_id,
        state,
    );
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

export function topic_wildcard_mention_allowed(
    state: SuggestionState,
    stream_id: number | undefined,
    topic: string,
): boolean {
    return !is_large_topic(state, stream_id, topic) || can_mention_many_users(state);
}

// The topic's participants are those who sent to it or reacted to
// its messages, among the loaded messages.
function is_large_topic(
    state: SuggestionState,
    stream_id: number | undefined,
    topic: string,
): boolean {
    if (stream_id === undefined) {
        return false;
    }
    const topic_key = topic.toLowerCase();
    const participant_ids = new Set<number>();
    for (const message of Object.values(state.messages)) {
        if (
            message.type !== "stream" ||
            message.stream_id !== stream_id ||
            message.topic.toLowerCase() !== topic_key
        ) {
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

export function query_matches_person(
    query: string,
    item: PersonItem,
    match_prefix = false,
): boolean {
    if (item.type === "broadcast") {
        return query_matches_string_in_order(query, item.name, " ", true);
    }
    if (
        query_matches_string_in_order_assume_canonicalized(
            remove_diacritics(query.toLowerCase()),
            remove_diacritics(item.user.full_name).toLowerCase(),
            " ",
            match_prefix,
        )
    ) {
        return true;
    }
    // As the web app, a user whose email the user can see also
    // matches by it.
    return (
        item.user.delivery_email !== null &&
        query_matches_string_in_order(remove_diacritics(query), item.user.delivery_email, " ", true)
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
    return Object.values(state.user_groups)
        .filter(
            (group) =>
                !group.is_system_group &&
                !group.deactivated &&
                is_user_in_setting_group(group.can_mention_group, state.current_user_id, state),
        )
        .toSorted((a, b) => a.id - b.id);
}

// Groups offered as direct message recipients: those small enough
// to message together.
export function get_user_groups_for_dm(state: SuggestionState): UserGroup[] {
    return Object.values(state.user_groups)
        .filter(
            (group) =>
                !group.deactivated &&
                group.name !== "role:internet" &&
                get_recursive_group_members(group, state).size <= MAX_GROUP_SIZE_FOR_DM,
        )
        .toSorted((a, b) => a.id - b.id);
}

// A check of whether the user may send a direct message to the
// recipients plus a candidate, or undefined when the user may message
// anyone. The web app also refuses a conversation it knows is empty
// when the user may not start one; the client cannot know that, so
// it offers the candidate and lets the server decide.
export function make_dm_permission_check(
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
        current_user_has_permission ||
        recipient_has_permission ||
        permission_user_ids.has(candidate_user_id);
}

// The people of the loaded messages: their senders and the
// participants of direct messages. The web app prefers them, as
// people who are active in the user's conversations.
function get_message_people(state: SuggestionState): User[] {
    const user_ids = new Set<number>();
    for (const message of Object.values(state.messages)) {
        user_ids.add(message.sender_id);
        if (message.type === "private") {
            for (const user_id of message.recipient_ids) {
                user_ids.add(user_id);
            }
        }
    }
    const people: User[] = [];
    for (const user_id of user_ids) {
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
                : state.channel_subscribers[options.stream_id]?.subscribed,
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
        ...Object.keys(state.muted_user_ids).map(Number),
        ...(options.exclude_user_ids ?? []),
    ]);
    const check_dm_permission =
        options.dm_permission_recipient_ids === undefined
            ? undefined
            : make_dm_permission_check(options.dm_permission_recipient_ids, state);
    const filter = (persons: User[]): PersonItem[] => {
        const items: PersonItem[] = persons
            .filter((user) => !excluded.has(user.user_id))
            .map((user) => ({type: "user", user}));
        if (options.want_broadcast) {
            items.push(
                ...broadcast_mentions(state, {
                    is_dm: options.is_dm,
                    stream_id: options.stream_id,
                    topic: options.topic,
                }),
            );
        }
        return items.filter(
            (item) =>
                query_matches_person(query, item) &&
                (item.type !== "user" ||
                    check_dm_permission === undefined ||
                    check_dm_permission(item.user.user_id)),
        );
    };

    // Searching only the people of the loaded messages is cheaper in
    // large organizations, and finds the people the user most likely
    // wants.
    let filtered_persons = filter(get_message_people(state));
    if (filtered_persons.length < MAX_ITEMS) {
        filtered_persons = filter(Object.values(state.users).filter((user) => user.is_active));
    }
    return sort_recipients({
        users: filtered_persons,
        query,
        context,
        groups: filtered_groups,
        state,
    });
}
