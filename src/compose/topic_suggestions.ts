// The suggestions of the compose box's topic field, as zulip/zulip's
// composebox_typeahead.ts makes them (Apache-2.0): the channel's
// topics that match what the user typed, best first, after the typed
// name itself when it is a new topic.

import type {Realm} from "../state/types.ts";
import {MAX_ITEMS} from "../typeahead/people_ranking.ts";
import {sorter} from "../typeahead/typeahead.ts";
import {get_final_topic_display_name, get_topic_matcher} from "../typeahead/typeahead_helper.ts";

type TopicRealm = Pick<Realm, "realm_empty_topic_display_name">;

export type TopicOption = {
    topic: string;
    // The typed name, which matches no topic of the channel.
    is_new: boolean;
};

// As the web app's should_suppress_topic_typeahead: no list when the
// user typed an existing topic and no other topic would show.
export function should_suppress_topic_suggestions(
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

// topics are the channel's, newest first. The list opens only once
// the user types, as the web app's does where topics can be created.
export function get_topic_suggestions(
    query: string,
    topics: string[],
    realm: TopicRealm,
): TopicOption[] {
    if (query === "" || should_suppress_topic_suggestions(query, topics, realm)) {
        return [];
    }
    const matcher = get_topic_matcher(query, realm);
    const matches = topics.filter((topic) => matcher(topic));
    const sorted = sorter(query, matches, (topic) => get_final_topic_display_name(topic, realm));
    if (sorted.length > 0 && !sorted.includes(query)) {
        sorted.unshift(query);
    }
    return sorted.slice(0, MAX_ITEMS).map((topic) => ({topic, is_new: !matches.includes(topic)}));
}
