// The suggestions of the compose box's topic field, as zulip/zulip's
// composebox_typeahead.ts makes them (Apache-2.0): the channel's
// topics that match what the user typed, best first, after the typed
// name itself when it is a new topic; and, once the user typed more
// than 3 characters, up to 3 people to switch to a direct message
// with.

import {is_user_muted} from "../muted_users.ts";
import {user_ids_string_to_ids_array} from "../people.ts";
import type {Realm} from "../state/realm.ts";
import type {AppState, User} from "../state/types.ts";
import {get_final_topic_display_name} from "../topics.ts";
import type {Recency, UserItem} from "../typeahead/people_ranking.ts";
import {MAX_ITEMS, sort_recipients} from "../typeahead/people_ranking.ts";
import type {SuggestionState} from "../typeahead/person_suggestions.ts";
import {
    make_check_message_permission_for_dm_candidate,
    query_matches_person,
} from "../typeahead/person_suggestions.ts";
import {clean_query_lowercase, sorter} from "../typeahead/typeahead.ts";
import {get_topic_matcher} from "../typeahead/typeahead_helper.ts";

type TopicRealm = Pick<Realm, "realm_empty_topic_display_name">;

export type TopicOption =
    | UserItem
    | {
          type: "topic";
          topic: string;
          // The typed name, which matches no topic of the channel.
          is_new: boolean;
      };

// The web app offers people only for longer queries, and at most
// this many.
const MIN_PEOPLE_QUERY_LENGTH = 4;
const MAX_PEOPLE = 3;

// No list when the user typed an existing topic and no other topic
// would show.
export function should_suppress_topic_typeahead(
    query: string,
    topics: string[],
    realm: TopicRealm,
): boolean {
    if (query === "") {
        return false;
    }
    const normalize = (topic: string): string =>
        get_final_topic_display_name(topic, realm).trim().toLowerCase();
    const normalized_query = normalize(query);
    if (topics.every((topic) => normalize(topic) !== normalized_query)) {
        return false;
    }
    const matcher = get_topic_matcher(query, realm);
    return topics.every((topic) => normalize(topic) === normalized_query || !matcher(topic));
}

// The people of the current view whose names start with the query,
// and, with fewer than 3 of them, the people of recent direct
// messages; only active people the user may message, ranked as
// mentions.
export function get_person_suggestion_for_topic_typeahead(
    raw_query: string,
    state: SuggestionState & Pick<AppState, "recent_dm_conversations">,
    options: {
        participant_ids: readonly number[];
        recency: Recency;
        stream_id: number | undefined;
        topic: string | undefined;
    },
): UserItem[] {
    const query = clean_query_lowercase(raw_query);
    const can_message = make_check_message_permission_for_dm_candidate([], state);
    const candidates = (user_ids: Iterable<number>): User[] => {
        const users: User[] = [];
        for (const user_id of user_ids) {
            const user = state.users[user_id];
            if (
                user?.is_active === true &&
                user_id !== state.current_user_id &&
                !is_user_muted(state, user_id) &&
                (can_message === undefined || can_message(user_id))
            ) {
                users.push(user);
            }
        }
        return users;
    };
    const matching = (users: User[]): UserItem[] =>
        users
            .map((user): UserItem => ({type: "user", user}))
            .filter((item) => query_matches_person(query, item, true));

    const participants = new Set(options.participant_ids);
    let people = matching(candidates(participants));
    if (people.length < MAX_PEOPLE) {
        const partner_ids = new Set<number>();
        for (const key of Object.keys(state.recent_dm_conversations)) {
            for (const user_id of user_ids_string_to_ids_array(key)) {
                if (!participants.has(user_id)) {
                    partner_ids.add(user_id);
                }
            }
        }
        people = [...people, ...matching(candidates(partner_ids))];
    }
    const subscribed =
        options.stream_id === undefined
            ? undefined
            : state.channel_subscribers[options.stream_id]?.subscribed;
    const sorted = sort_recipients({
        users: people,
        query,
        context: {
            recency: options.recency,
            stream_id: options.stream_id,
            topic: options.topic,
            subscribed,
        },
        state,
        max_num_items: MAX_PEOPLE,
    });
    return sorted.filter((item): item is UserItem => item.type === "user");
}

// topics are the channel's, newest first. The list opens only once
// the user types, except where the user may only pick one of the
// topics there are.
// The people come last, in the places they need.
export function get_topic_suggestions(
    query: string,
    topics: string[],
    realm: TopicRealm,
    can_create_topic: boolean,
    people: readonly UserItem[] = [],
): TopicOption[] {
    if (
        (query === "" && can_create_topic) ||
        (people.length === 0 && should_suppress_topic_typeahead(query, topics, realm))
    ) {
        return [];
    }
    const matcher = get_topic_matcher(query, realm);
    const matches = topics.filter((topic) => matcher(topic));
    const sorted = sorter(query, matches, (topic) => get_final_topic_display_name(topic, realm));
    if (can_create_topic && sorted.length > 0 && !sorted.includes(query)) {
        sorted.unshift(query);
    }
    return [
        ...sorted.slice(0, MAX_ITEMS - people.length).map((topic): TopicOption => ({
            type: "topic",
            topic,
            is_new: !matches.includes(topic),
        })),
        ...people,
    ];
}

// Whether the query is long enough to offer people.
export function wants_people(query: string): boolean {
    return query.length >= MIN_PEOPLE_QUERY_LENGTH;
}
