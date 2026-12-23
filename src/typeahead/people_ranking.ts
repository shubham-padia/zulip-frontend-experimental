// How typeaheads rank people, user groups and wildcard mentions.
// Ported from zulip/zulip's web/src/typeahead_helper.ts (Apache-2.0),
// so that people come in the same order as in the Zulip web app.

import {$t} from "../i18n.ts";
import {message_outlines} from "../state/message_outlines.ts";
import type {MessageOutline} from "../state/message_outlines.ts";
import type {AppState, User, UserGroup} from "../state/types.ts";
import {get_recursive_group_members} from "../state/user_groups.ts";
import {topic_key} from "../topics.ts";

import {create_lazy_snapshot} from "./lazy_snapshot.ts";
import type {LazySnapshot} from "./lazy_snapshot.ts";
import {contains_diacritics, triage_raw} from "./typeahead.ts";

// Typeaheads show at most this many items, as in the web app.
export const MAX_ITEMS = 50;

export type UserItem = {type: "user"; user: User};
// A wildcard mention, such as @all. idx keeps the order in which
// the typeahead lists them.
export type BroadcastItem = {type: "broadcast"; name: string; idx: number};
export type GroupItem = {type: "user_group"; group: UserGroup};
export type PersonItem = UserItem | BroadcastItem;

// What ranking people needs from the loaded messages, as the web
// app's pm_conversations and recent_senders modules keep it.
export type Recency = {
    // The newest direct message with each user, 1:1 or in a group.
    latest_dm_message_id: Map<number, number>;
    // The newest message each user sent to a channel, by channel id.
    channel_senders: Map<number, Map<number, number>>;
    // The newest message each user sent to a topic, by topic_key().
    topic_senders: Map<string, Map<number, number>>;
    // The newest message of each topic of the loaded messages, by
    // channel id and topic.
    channel_topics: Map<number, Map<string, number>>;
    // The loaded messages of each topic, by topic_key.
    topic_message_ids: Map<string, number[]>;
    // The senders of the loaded messages and the participants of
    // their direct messages, as the web app's
    // people.get_message_people.
    message_user_ids: Set<number>;
};

function note_max<K>(map: Map<K, number>, key: K, value: number): void {
    if (value > (map.get(key) ?? 0)) {
        map.set(key, value);
    }
}

function entries_of<K, L>(map: Map<K, Map<L, number>>, key: K): Map<L, number> {
    let entries = map.get(key);
    if (entries === undefined) {
        entries = new Map();
        map.set(key, entries);
    }
    return entries;
}

type RecencyState = Pick<AppState, "messages" | "recent_dm_conversations" | "current_user_id">;

export function build_recency(
    state: RecencyState,
    messages: Iterable<MessageOutline> = Object.values(state.messages),
): Recency {
    const recency: Recency = {
        latest_dm_message_id: new Map(),
        channel_senders: new Map(),
        topic_senders: new Map(),
        channel_topics: new Map(),
        topic_message_ids: new Map(),
        message_user_ids: new Set(),
    };
    for (const [key, message_id] of Object.entries(state.recent_dm_conversations)) {
        for (const user_id of key.split(",")) {
            if (user_id !== "") {
                note_max(recency.latest_dm_message_id, Number(user_id), message_id);
            }
        }
    }
    for (const message of messages) {
        recency.message_user_ids.add(message.sender_id);
        if (message.type === "private") {
            for (const user_id of message.recipient_ids) {
                recency.message_user_ids.add(user_id);
            }
        } else {
            const key = topic_key(message.stream_id, message.topic);
            const message_ids = recency.topic_message_ids.get(key);
            if (message_ids === undefined) {
                recency.topic_message_ids.set(key, [message.id]);
            } else {
                message_ids.push(message.id);
            }
        }
        if (message.is_local_echo) {
            continue;
        }
        if (message.type === "private") {
            for (const user_id of message.recipient_ids) {
                if (user_id !== state.current_user_id) {
                    note_max(recency.latest_dm_message_id, user_id, message.id);
                }
            }
        } else {
            const channel_senders = entries_of(recency.channel_senders, message.stream_id);
            note_max(channel_senders, message.sender_id, message.id);
            const topic_senders = entries_of(
                recency.topic_senders,
                topic_key(message.stream_id, message.topic),
            );
            note_max(topic_senders, message.sender_id, message.id);
            const channel_topics = entries_of(recency.channel_topics, message.stream_id);
            note_max(channel_topics, message.topic, message.id);
        }
    }
    return recency;
}

// The recency that suggestions rank by, worked out when a typeahead
// first needs it. The state must be the app's store.
export function create_recency_snapshot(state: RecencyState): LazySnapshot<Recency> {
    return create_lazy_snapshot(() => build_recency(state, message_outlines(state)));
}

// A channel's topics, newest first, as far as the client knows them,
// for suggestions that must not wait: the server's list, if it is
// loaded, otherwise the topics of the loaded messages. As the web
// app's stream_topic_history.get_recent_topic_names.
export function known_topics(
    state: Pick<AppState, "topics">,
    get_recency: () => Pick<Recency, "channel_topics">,
    channel_id: number,
): string[] {
    const listed = state.topics[channel_id];
    if (listed !== undefined) {
        return listed.map((summary) => summary.topic);
    }
    return [...(get_recency().channel_topics.get(channel_id) ?? [])]
        .toSorted((a, b) => b[1] - a[1])
        .map(([topic]) => topic);
}

// Where the user is writing: a channel and topic, or neither for a
// direct message.
export type RankingContext = {
    recency: Recency;
    stream_id?: number | undefined;
    topic?: string | undefined;
    // The channel's subscribers, as far as they are loaded.
    subscribed?: Readonly<Record<number, boolean>> | undefined;
};

function is_subscriber(context: RankingContext, user_id: number): boolean {
    return context.subscribed?.[user_id] === true;
}

function topic_sender_id(context: RankingContext, stream_id: number, user_id: number): number {
    return (
        context.recency.topic_senders
            .get(topic_key(stream_id, context.topic ?? ""))
            ?.get(user_id) ?? 0
    );
}

function channel_sender_id(context: RankingContext, stream_id: number, user_id: number): number {
    return context.recency.channel_senders.get(stream_id)?.get(user_id) ?? 0;
}

// Users with a more recent direct message come first, then users
// with shorter names once the user typed something, then by name.
export function compare_users_for_dms(
    user_a: User,
    user_b: User,
    recency: Recency,
    query = "",
): number {
    const a_message_id = recency.latest_dm_message_id.get(user_a.user_id);
    const b_message_id = recency.latest_dm_message_id.get(user_b.user_id);
    if (a_message_id !== undefined && b_message_id !== undefined) {
        if (a_message_id !== b_message_id) {
            return a_message_id > b_message_id ? -1 : 1;
        }
    } else if (a_message_id !== undefined) {
        return -1;
    } else if (b_message_id !== undefined) {
        return 1;
    }
    if (query.length > 0) {
        const name_len_diff = user_a.full_name.length - user_b.full_name.length;
        if (name_len_diff !== 0) {
            return name_len_diff < 0 ? -1 : 1;
        }
    }
    return user_a.full_name.localeCompare(user_b.full_name);
}

// The channel's subscribers first, then users who sent to the topic,
// then to the channel, then by direct messages.
function compare_users_for_streams(
    user_a: User,
    user_b: User,
    stream_id: number,
    context: RankingContext,
): number {
    const a_is_subscribed = is_subscriber(context, user_a.user_id);
    if (a_is_subscribed !== is_subscriber(context, user_b.user_id)) {
        return a_is_subscribed ? -1 : 1;
    }
    const by_topic =
        topic_sender_id(context, stream_id, user_b.user_id) -
        topic_sender_id(context, stream_id, user_a.user_id);
    if (by_topic !== 0) {
        return by_topic;
    }
    const by_channel =
        channel_sender_id(context, stream_id, user_b.user_id) -
        channel_sender_id(context, stream_id, user_a.user_id);
    if (by_channel !== 0) {
        return by_channel;
    }
    return compare_users_for_dms(user_a, user_b, context.recency);
}

// Whether a user ranks above (-1) or below (1) a wildcard mention:
// above if they are subscribed to the channel or sent to it, or the
// user has direct messages with them.
function compare_user_with_wildcard(user: User, context: RankingContext): number {
    const {stream_id} = context;
    if (
        stream_id !== undefined &&
        (is_subscriber(context, user.user_id) ||
            topic_sender_id(context, stream_id, user.user_id) > 0 ||
            channel_sender_id(context, stream_id, user.user_id) > 0)
    ) {
        return -1;
    }
    return context.recency.latest_dm_message_id.has(user.user_id) ? -1 : 1;
}

export function compare_people_for_relevance(
    person_a: PersonItem,
    person_b: PersonItem,
    context: RankingContext,
    query = "",
): number {
    if (person_a.type === "user" && person_b.type === "user") {
        if (context.stream_id !== undefined) {
            return compare_users_for_streams(
                person_a.user,
                person_b.user,
                context.stream_id,
                context,
            );
        }
        return compare_users_for_dms(person_a.user, person_b.user, context.recency, query);
    }
    if (person_a.type === "user") {
        return compare_user_with_wildcard(person_a.user, context);
    }
    if (person_b.type === "user") {
        return -compare_user_with_wildcard(person_b.user, context);
    }
    return person_a.idx - person_b.idx;
}

// The names of the system groups, as the web app shows them.
export function get_display_group_name(group_name: string): string {
    switch (group_name) {
        case "role:internet":
            return $t({defaultMessage: "Everyone on the internet"});
        case "role:everyone":
            return $t({defaultMessage: "Everyone including guests"});
        case "role:members":
            return $t({defaultMessage: "Everyone except guests"});
        case "role:fullmembers":
            return $t({defaultMessage: "Full members"});
        case "role:moderators":
            return $t({defaultMessage: "Moderators"});
        case "role:administrators":
            return $t({defaultMessage: "Administrators"});
        case "role:owners":
            return $t({defaultMessage: "Owners"});
        case "role:nobody":
            return $t({defaultMessage: "Nobody"});
    }
    return group_name;
}

// The names a group matches: its display name, and "Members" for
// the group of members.
export function group_matching_names(group: UserGroup): string[] {
    const names = [get_display_group_name(group.name)];
    if (group.name === "role:members") {
        names.push($t({defaultMessage: "Members"}));
    }
    return names;
}

function person_name(item: PersonItem): string {
    return item.type === "user" ? item.user.full_name : item.name;
}

function person_email(item: PersonItem): string {
    return item.type === "user" ? item.user.email : item.name;
}

function get_user_matches_with_quality<T extends PersonItem>(
    users: T[],
    query: string,
    sort_relevance: (items: T[]) => T[],
): {best: () => T[]; ok: () => T[]; worst: () => T[]} {
    const name_results = triage_raw(query, users, (p) => [person_name(p)]);
    const email_results = triage_raw(query, name_results.no_matches, (p) => [person_email(p)]);
    const best = (): T[] => {
        if (contains_diacritics(query)) {
            return [
                ...sort_relevance([
                    ...name_results.exact_matches,
                    ...name_results.begins_with_case_insensitive_diacritic_matches,
                ]),
                ...sort_relevance([
                    ...name_results.begins_with_case_sensitive_matches,
                    ...name_results.begins_with_case_insensitive_matches,
                ]),
                ...sort_relevance(name_results.word_boundary_matches),
            ];
        }
        return [
            ...sort_relevance([
                ...name_results.exact_matches,
                ...name_results.begins_with_case_sensitive_matches,
                ...name_results.begins_with_case_insensitive_matches,
            ]),
            ...sort_relevance(name_results.word_boundary_matches),
        ];
    };
    const ok = (): T[] => [
        ...sort_relevance([
            ...email_results.exact_matches,
            ...email_results.begins_with_case_insensitive_diacritic_matches,
            ...email_results.begins_with_case_sensitive_matches,
            ...email_results.begins_with_case_insensitive_matches,
        ]),
        ...sort_relevance(email_results.word_boundary_matches),
    ];
    const worst = (): T[] => sort_relevance(email_results.no_matches);
    return {best, ok, worst};
}

function is_empty_group(group: UserGroup, state: Pick<AppState, "user_groups">): boolean {
    return get_recursive_group_members(group, state).size === 0;
}

// People and groups, best match first: users by name, groups, bots
// by name, users by email, bots by email, then the rest. Only the
// first matching channel-wide wildcard is kept, since they all do
// the same.
export function sort_recipients<T extends PersonItem>(options: {
    users: T[];
    query: string;
    context: RankingContext;
    groups?: GroupItem[];
    state: Pick<AppState, "user_groups">;
    max_num_items?: number;
}): (T | GroupItem)[] {
    const {query, context, state} = options;
    const max_num_items = options.max_num_items ?? MAX_ITEMS;
    const sort_relevance = (items: T[]): T[] =>
        items.toSorted((a, b) => compare_people_for_relevance(a, b, context, query));
    const is_bot = (item: T): boolean => item.type === "user" && item.user.is_bot;
    const users = get_user_matches_with_quality(
        options.users.filter((item) => !is_bot(item)),
        query,
        sort_relevance,
    );
    const bots = get_user_matches_with_quality(
        options.users.filter((item) => is_bot(item)),
        query,
        sort_relevance,
    );
    const group_results = triage_raw(query, options.groups ?? [], (g) =>
        group_matching_names(g.group),
    );
    const best_groups = (): GroupItem[] => [
        ...group_results.exact_matches,
        ...group_results.begins_with_case_insensitive_diacritic_matches,
        ...group_results.begins_with_case_sensitive_matches,
        ...group_results.begins_with_case_insensitive_matches,
        ...group_results.word_boundary_matches,
    ];
    const worst_groups = (): GroupItem[] => group_results.no_matches;

    const getters: (() => (T | GroupItem)[])[] = [
        users.best,
        best_groups,
        bots.best,
        users.ok,
        bots.ok,
        users.worst,
        worst_groups,
        bots.worst,
    ];
    const recipients: (T | GroupItem)[] = [];
    let stream_wildcard_included = false;
    for (const getter of getters) {
        if (recipients.length >= max_num_items) {
            break;
        }
        for (const item of getter()) {
            if (item.type === "user_group") {
                if (!is_empty_group(item.group, state)) {
                    recipients.push(item);
                }
            } else if (item.type === "broadcast" && item.name !== "topic") {
                if (!stream_wildcard_included) {
                    recipients.push(item);
                    stream_wildcard_included = true;
                }
            } else {
                recipients.push(item);
            }
        }
    }
    return recipients.slice(0, max_num_items);
}
