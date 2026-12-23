// Suggestions of the search bar, as zulip/zulip's
// web/src/search_suggestion.ts makes them (Apache-2.0). Each one is
// a search string, the pills and text it stands for, such as
// "channel:9 topic:lunch": the completion of what the user typed,
// added to the pills already in the search bar.

import {narrow_place} from "../narrow_place.ts";
import type {
    NarrowCanonicalTerm,
    NarrowOperator,
    NarrowTermContext,
    SearchTermSuggestion,
} from "../narrow_terms.ts";
import {
    convert_suggestion_to_term,
    parse_search_string,
    term_to_suggestion,
    unparse_search_terms,
} from "../narrow_terms.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_to_terms} from "../narrow_url.ts";
import {get_visible_email, pm_lookup_key_from_user_ids} from "../people.ts";
import {display_parts} from "../resolved_topic.ts";
import {subscribed_channels} from "../state/channel_info.ts";
import type {AppState, Channel, User} from "../state/types.ts";
import {get_final_topic_display_name} from "../topics.ts";
import type {Recency} from "../typeahead/people_ranking.ts";
import {MAX_ITEMS, compare_users_for_dms, known_topics} from "../typeahead/people_ranking.ts";
import {contains_diacritics, sorter, triage} from "../typeahead/typeahead.ts";
import {remove_diacritics, strcmp} from "../util.ts";

import {get_matching_default_date_suggestions} from "./date_suggestions.ts";

export type SearchSuggestionState = Pick<
    AppState,
    | "is_spectator"
    | "channels"
    | "unsubscribed_channels"
    | "archived_channels"
    | "users"
    | "topics"
    | "messages"
    | "recent_dm_conversations"
    | "current_user_id"
    | "realm"
>;

type TermPattern = {operator: NarrowOperator; operand?: string};

const common_incompatible: TermPattern[] = [
    {operator: "is", operand: "dm"},
    {operator: "channel"},
    {operator: "dm-including"},
    {operator: "dm"},
    {operator: "in"},
];
const channel_incompatible: TermPattern[] = [...common_incompatible, {operator: "channels"}];
const conversation_topic_incompatible: TermPattern[] = [
    {operator: "is", operand: "resolved"},
    {operator: "is", operand: "dm"},
    {operator: "dm"},
    {operator: "dm-including"},
];

// For each suggestion, the terms of the search that rule it out.
const incompatible_patterns: Record<string, TermPattern[]> = {
    channel: channel_incompatible,
    channels: channel_incompatible,
    "channels:public": [
        ...common_incompatible,
        {operator: "channels", operand: "public"},
        {operator: "channels", operand: "web-public"},
    ],
    "channels:web-public": [
        ...common_incompatible,
        {operator: "channels", operand: "public"},
        {operator: "channels", operand: "web-public"},
    ],
    "channels:archived": [...common_incompatible, {operator: "channels", operand: "archived"}],
    topic: [
        {operator: "dm"},
        {operator: "is", operand: "dm"},
        {operator: "dm-including"},
        {operator: "topic"},
    ],
    dm: [
        {operator: "dm"},
        {operator: "channel"},
        {operator: "channels"},
        {operator: "is", operand: "resolved"},
    ],
    "dm-including": [{operator: "channel"}, {operator: "channels"}],
    "is:resolved": conversation_topic_incompatible,
    "-is:resolved": conversation_topic_incompatible,
    "is:dm": [
        {operator: "is", operand: "dm"},
        {operator: "is", operand: "resolved"},
        {operator: "channel"},
        {operator: "dm"},
        {operator: "in"},
        {operator: "topic"},
        {operator: "channels"},
    ],
    mentions: [{operator: "mentions"}],
    sender: [{operator: "sender"}],
    "is:starred": [{operator: "is", operand: "starred"}],
    "is:mentioned": [{operator: "is", operand: "mentioned"}],
    "is:followed": [
        {operator: "is", operand: "followed"},
        {operator: "is", operand: "dm"},
        {operator: "dm"},
        {operator: "dm-including"},
    ],
    "is:alerted": [{operator: "is", operand: "alerted"}],
    "is:unread": [{operator: "is", operand: "unread"}],
    "is:muted": [
        {operator: "is", operand: "muted"},
        {operator: "in", operand: "home"},
    ],
    // With both, the narrow uses only the date, which would confuse.
    date: [{operator: "date"}, {operator: "near"}],
    near: [{operator: "date"}],
    "has:link": [{operator: "has", operand: "link"}],
    "has:image": [{operator: "has", operand: "image"}],
    "has:attachment": [{operator: "has", operand: "attachment"}],
    "has:reaction": [{operator: "has", operand: "reaction"}],
};

// What the is: and has: suggestions match, besides their own text,
// so that typing "starred" or "links" finds them.
const descriptions: Record<string, string> = {
    "is:resolved": "resolved topics",
    "-is:resolved": "unresolved topics",
    "is:dm": "direct messages",
    "is:starred": "starred messages",
    "is:mentioned": "messages that mention you",
    "is:followed": "followed topics",
    "is:alerted": "alerted messages",
    "is:unread": "unread messages",
    "is:muted": "muted messages",
    "has:link": "messages with links",
    "has:image": "messages with images",
    "has:attachment": "messages with attachments",
    "has:reaction": "messages with reactions",
};

// Excluding one channel, such as with "-channel:", leaves the others to
// choose from, so negated terms rule out nothing, as in the web app.
function matches_pattern(terms: readonly NarrowCanonicalTerm[], patterns: TermPattern[]): boolean {
    return patterns.some((pattern) =>
        terms.some(
            (term) =>
                !term.negated &&
                term.operator === pattern.operator &&
                (pattern.operand === undefined || String(term.operand) === pattern.operand),
        ),
    );
}

function compatible(terms: readonly NarrowCanonicalTerm[], suggestions: string[]): string[] {
    return suggestions.filter(
        (suggestion) => !matches_pattern(terms, incompatible_patterns[suggestion] ?? []),
    );
}

// As the web app's common.phrase_match: the query starts the phrase
// or one of its words.
export function phrase_match(query: string, phrase: string): boolean {
    return ` ${phrase.toLowerCase()}`.includes(` ${query.toLowerCase()}`);
}

type Filterer = (last: SearchTermSuggestion, terms: NarrowCanonicalTerm[]) => string[];

function special_filter_suggestions(last: SearchTermSuggestion, suggestions: string[]): string[] {
    const negated_search = last.operator === "search" && last.operand.startsWith("-");
    let candidates = suggestions;
    if (last.negated || negated_search) {
        candidates = candidates
            .filter((suggestion) => suggestion !== "-is:resolved")
            .map((suggestion) => `-${suggestion}`);
    }
    const last_string = unparse_search_terms([last]).toLowerCase();
    return candidates.filter((suggestion) => {
        if (last_string === "") {
            return true;
        }
        const operand = suggestion.slice(suggestion.indexOf(":") + 1);
        return (
            suggestion.toLowerCase().startsWith(last_string) ||
            (last.operator === "search" && operand.toLowerCase().startsWith(last_string)) ||
            descriptions[suggestion.replace(/^-(?!is:resolved)/, "")]
                ?.toLowerCase()
                .startsWith(last_string) === true
        );
    });
}

function channels_filter_suggestions(state: SearchSuggestionState): Filterer {
    return (last, terms) => {
        if (last.operator !== "channels") {
            return [];
        }
        const has_web_public = [
            state.channels,
            state.unsubscribed_channels,
            state.archived_channels,
        ].some((channels) => Object.values(channels).some((channel) => channel.is_web_public));
        return special_filter_suggestions(
            last,
            compatible(terms, [
                ...(state.is_spectator ? [] : ["channels:public"]),
                ...(has_web_public ? ["channels:web-public"] : []),
                "channels:archived",
            ]),
        );
    };
}

function operator_suggestions(last: SearchTermSuggestion, terms: NarrowCanonicalTerm[]): string[] {
    if (last.operator !== "search" && last.operator !== "") {
        return [];
    }
    const negated = last.operand.startsWith("-");
    const choices: NarrowOperator[] =
        last.operator === ""
            ? ["channels", "channel"]
            : ["channels", "channel", "topic", "dm", "dm-including", "sender", "near", "mentions"];
    // A date cannot be excluded.
    if (!negated) {
        choices.push("date");
    }
    // The old names find the operators too, after the current names.
    const legacy_choices: [name: string, operator: NarrowOperator][] = [
        ["streams", "channels"],
        ["stream", "channel"],
    ];
    if (last.operator === "search") {
        legacy_choices.unshift(["from", "sender"], ["pm-with", "dm"]);
    }
    const typed = negated ? last.operand.slice(1) : last.operand;
    const matching = [
        ...choices.filter((choice) => phrase_match(typed, choice)),
        ...legacy_choices
            .filter(([name]) => phrase_match(typed, name))
            .map(([, operator]) => operator),
    ];
    return [...new Set(matching)]
        .filter((operator) => !matches_pattern(terms, incompatible_patterns[operator] ?? []))
        .map((operator) => unparse_search_terms([{operator, operand: "", negated}], true));
}

function is_filter_suggestions(state: SearchSuggestionState): Filterer {
    return (last, terms) => {
        const suggestions = compatible(terms, [
            ...(state.is_spectator
                ? []
                : [
                      "is:dm",
                      "is:starred",
                      "is:mentioned",
                      "is:followed",
                      "is:alerted",
                      "is:unread",
                      "is:muted",
                  ]),
            "is:resolved",
            "-is:resolved",
        ]);
        const result = special_filter_suggestions(last, suggestions);
        // For anyone with "is:private" in their muscle memory.
        if (
            suggestions.includes("is:dm") &&
            last.operator === "is" &&
            phrase_match(last.operand, "private")
        ) {
            result.push(
                unparse_search_terms([{operator: "is", operand: "dm", negated: last.negated}]),
            );
        }
        return result;
    };
}

function has_filter_suggestions(
    last: SearchTermSuggestion,
    terms: NarrowCanonicalTerm[],
): string[] {
    return special_filter_suggestions(
        last,
        compatible(terms, ["has:link", "has:image", "has:attachment", "has:reaction"]),
    );
}

function date_suggestions(last: SearchTermSuggestion, terms: NarrowCanonicalTerm[]): string[] {
    if (
        (last.operator !== "date" && last.operator !== "search") ||
        last.negated ||
        matches_pattern(terms, incompatible_patterns["date"]!)
    ) {
        return [];
    }
    return get_matching_default_date_suggestions(last.operand);
}

function sent_by_me_suggestions(state: SearchSuggestionState): Filterer {
    return (last, terms) => {
        if (matches_pattern(terms, incompatible_patterns["sender"]!)) {
            return [];
        }
        const last_string = unparse_search_terms([last]).toLowerCase();
        const negated =
            last.negated || (last.operator === "search" && last.operand.startsWith("-"));
        const sign = negated ? "-" : "";
        const sender_query = `${sign}sender:${state.current_user_id}`;
        const email = state.users[state.current_user_id]?.email ?? "";
        if (
            last.operator === "" ||
            sender_query.startsWith(last_string) ||
            `${sign}sender:me`.startsWith(last_string) ||
            `${sign}from`.startsWith(last_string) ||
            `${sign}sender:${email}`.startsWith(last_string) ||
            last_string === `${sign}sent`
        ) {
            return [sender_query];
        }
        return [];
    };
}

function sorted_channel_matches(state: SearchSuggestionState, query: string): Channel[] {
    const channels = subscribed_channels(state);
    const by_name = new Map(channels.map((channel) => [channel.name, channel]));
    // In the server's order, as Zulip: names compared by code unit,
    // so that uppercase letters go first.
    const names = channels.map((channel) => channel.name).toSorted();
    return triage(query, names, (name) => name).matches.map((name) => by_name.get(name)!);
}

// A channel id's digits may come from a name the user typed, so they
// match only at the start of a word: "channel:Venice", with id 7,
// does not suggest "release-7".
function channel_matches_for_id(state: SearchSuggestionState, query: string): Channel[] {
    return sorted_channel_matches(state, query).filter((channel) =>
        phrase_match(query, channel.name),
    );
}

function channel_suggestion(channel: Channel, negated: boolean): string {
    return unparse_search_terms([
        {operator: "channel", operand: String(channel.stream_id), negated},
    ]);
}

function channel_suggestions(state: SearchSuggestionState, context: NarrowTermContext): Filterer {
    return (last, terms) => {
        if (
            (last.operator !== "channel" && last.operator !== "search" && last.operator !== "") ||
            matches_pattern(terms, incompatible_patterns["channel"]!)
        ) {
            return [];
        }
        // For a channel named in full, its name finds its siblings,
        // such as "core team" for "core", and its id finds a channel
        // whose name starts with the digits, such as "7th floor".
        const term =
            last.operator === "channel" ? convert_suggestion_to_term(last, context) : undefined;
        const matches =
            term?.operator === "channel"
                ? [
                      ...sorted_channel_matches(state, context.channel_name(term.operand) ?? ""),
                      ...channel_matches_for_id(state, String(term.operand)),
                  ]
                : sorted_channel_matches(state, last.operand);
        return [...new Set(matches)]
            .slice(0, MAX_ITEMS)
            .map((channel) => channel_suggestion(channel, last.negated));
    };
}

function person_suggestions(
    people: () => User[],
    operator: "dm" | "sender" | "dm-including" | "mentions",
): Filterer {
    return (raw_last, terms) => {
        // is:dm suggests people to narrow the direct messages to.
        const last =
            raw_last.operator === "is" && raw_last.operand === "dm"
                ? {operator: "dm" as const, operand: "", negated: false}
                : raw_last;
        if (
            (last.operator !== "search" && last.operator !== operator) ||
            matches_pattern(terms, incompatible_patterns[operator] ?? [])
        ) {
            return [];
        }
        return people()
            .slice(0, MAX_ITEMS)
            .map((person) => {
                const suggestion: SearchTermSuggestion[] = [
                    {operator, operand: String(person.user_id), negated: last.negated},
                ];
                // "-dm:" still means to search direct messages.
                if (last.negated && operator === "dm") {
                    suggestion.unshift({operator: "is", operand: "dm", negated: false});
                }
                return unparse_search_terms(suggestion);
            });
    };
}

// As the web app's people.build_person_matcher: each word of the
// query starts a word of the name, or the query starts the email the
// user can see, or is the user's id.
function person_matcher(raw_query: string): (user: User) => boolean {
    const query = raw_query.trim().toLowerCase();
    const termlets = query.split(/\s+/).map((termlet) => ({
        termlet,
        strip: !contains_diacritics(termlet),
    }));
    return (user) => {
        if (String(user.user_id) === query) {
            return true;
        }
        if (get_visible_email(user).toLowerCase().startsWith(query)) {
            return true;
        }
        return termlets.every(({termlet, strip}) => {
            const name = strip ? remove_diacritics(user.full_name) : user.full_name;
            return name
                .toLowerCase()
                .split(" ")
                .some((word) => word.startsWith(termlet));
        });
    };
}

const MIN_MESSAGE_PEOPLE = 5;

function make_people_getter(
    state: SearchSuggestionState,
    get_recency: () => Recency,
    last: SearchTermSuggestion,
): () => User[] {
    let people: User[] | undefined;
    return () => {
        if (people !== undefined) {
            return people;
        }
        const query = last.operator === "is" && last.operand === "dm" ? "" : last.operand;
        const recency = get_recency();
        const matches = person_matcher(query);
        // Deactivated users too, whose messages remain.
        const matching = Object.values(state.users).filter(
            (user) => !user.is_deleted && matches(user),
        );
        // As the web app's get_people_for_search_bar, the people of the
        // loaded messages are enough, if they are not too few.
        const message_people = matching.filter((user) =>
            recency.message_user_ids.has(user.user_id),
        );
        people = (message_people.length >= MIN_MESSAGE_PEOPLE ? message_people : matching).toSorted(
            (a, b) => compare_users_for_dms(a, b, recency),
        );
        return people;
    };
}

const MAX_GROUP_PEOPLE = 15;

// With a dm: or dm-including: pill last, the people to add to it,
// as the web app's get_group_suggestions: by how recently the
// conversation they would make had messages, then as for a DM.
function group_suggestions(
    state: SearchSuggestionState,
    get_recency: () => Recency,
    operator: "dm" | "dm-including",
): Filterer {
    return (last, terms) => {
        const group_term = terms.at(-1);
        if (group_term?.operator !== operator) {
            return [];
        }
        // What the user typed since the pill may be a person to add.
        if (last.operator !== "search" && last.operator !== "") {
            return [];
        }
        const query = last.operand.trim();
        const existing = group_term.operand;
        if (existing.some((user_id) => state.users[user_id] === undefined)) {
            return [];
        }
        const matches = person_matcher(query);
        const recency = get_recency();
        const group_message_id = (user_id: number): number =>
            state.recent_dm_conversations[
                pm_lookup_key_from_user_ids([...existing, user_id], state.current_user_id)
            ] ?? 0;
        return Object.values(state.users)
            .filter(
                (user) =>
                    !user.is_deleted &&
                    user.user_id !== state.current_user_id &&
                    !existing.includes(user.user_id) &&
                    (query === "" || matches(user)),
            )
            .toSorted(
                (a, b) =>
                    group_message_id(b.user_id) - group_message_id(a.user_id) ||
                    compare_users_for_dms(a, b, recency),
            )
            .slice(0, MAX_GROUP_PEOPLE)
            .map((person) => {
                const suggestion: SearchTermSuggestion[] = [
                    {
                        operator,
                        operand: [...existing, person.user_id].join(","),
                        negated: group_term.negated,
                    },
                ];
                if (operator === "dm" && group_term.negated) {
                    suggestion.unshift({operator: "is", operand: "dm", negated: false});
                }
                return unparse_search_terms(suggestion);
            });
    };
}

const MAX_TOPICS = 10;

type TopicEntry = {channel_id: number; topic: string};

// Topics rank by their name without the resolved prefix, so that
// "✔ lunch" ranks as "lunch" does for "lu".
function without_resolved_prefix(entry: TopicEntry): string {
    return display_parts(entry.topic)[1];
}

// The topics of the scoped channel, and of the other channels, newest
// first. Each gets its own budget of matches, and the scoped channel's
// rank first.
function gather_topic_entries(
    state: SearchSuggestionState,
    get_recency: () => Recency,
    scoped_channel_id: number | undefined,
    include_other_channels: boolean,
    excluded: ReadonlySet<number>,
    load_channel_topics: (channel_id: number) => void,
): {scoped: TopicEntry[]; others: TopicEntry[]} {
    const entries = (id: number): TopicEntry[] =>
        known_topics(state, get_recency, id).map((topic) => ({channel_id: id, topic}));
    let scoped: TopicEntry[] = [];
    if (scoped_channel_id !== undefined && !excluded.has(scoped_channel_id)) {
        load_channel_topics(scoped_channel_id);
        scoped = entries(scoped_channel_id);
    }
    const others = include_other_channels
        ? subscribed_channels(state)
              .map((channel) => channel.stream_id)
              .filter((id) => id !== scoped_channel_id && !excluded.has(id))
              .flatMap((id) => entries(id))
        : [];
    return {scoped, others};
}

// As the web app's get_topic_suggestions_from_candidates: the newest
// topics for no guess, otherwise the first that match it.
function topics_matching(
    state: SearchSuggestionState,
    candidates: TopicEntry[],
    guess: string,
): TopicEntry[] {
    if (guess === "") {
        return candidates.slice(0, MAX_TOPICS);
    }
    return candidates
        .filter((entry) =>
            phrase_match(guess, get_final_topic_display_name(entry.topic, state.realm)),
        )
        .slice(0, MAX_TOPICS);
}

function negated_channel_ids(terms: readonly NarrowCanonicalTerm[]): Set<number> {
    return new Set(
        terms
            .filter((term) => term.operator === "channel" && term.negated)
            .map((term) => Number(term.operand)),
    );
}

function topic_suggestion(entry: TopicEntry, negated: boolean, with_channel: boolean): string {
    const suggestion: SearchTermSuggestion[] = [{operator: "topic", operand: entry.topic, negated}];
    if (with_channel) {
        suggestion.unshift({
            operator: "channel",
            operand: String(entry.channel_id),
            negated: false,
        });
    }
    return unparse_search_terms(suggestion);
}

function topic_suggestions(
    state: SearchSuggestionState,
    get_recency: () => Recency,
    context: NarrowTermContext,
    current_channel_id: number | undefined,
    load_channel_topics: (channel_id: number) => void,
): Filterer {
    return (last, terms) => {
        if (
            (last.operator !== "channel" &&
                last.operator !== "topic" &&
                last.operator !== "search") ||
            matches_pattern(terms, incompatible_patterns["topic"]!)
        ) {
            return [];
        }
        const channel_term = terms.find((term) => term.operator === "channel" && !term.negated);
        let channel_id: number | undefined;
        let guess: string;
        let other_channels = true;
        if (last.operator === "channel") {
            // channel:Rome shows Rome's topics.
            guess = "";
            const term = convert_suggestion_to_term(last, context);
            if (term?.operator !== "channel") {
                return [];
            }
            channel_id = term.operand;
            other_channels = false;
        } else {
            guess = last.operand;
            if (channel_term?.operator === "channel") {
                channel_id = channel_term.operand;
                other_channels = false;
            } else {
                channel_id = current_channel_id;
            }
        }
        const {scoped, others} = gather_topic_entries(
            state,
            get_recency,
            channel_id,
            other_channels,
            negated_channel_ids(terms),
            load_channel_topics,
        );
        const pick = (candidates: TopicEntry[]): TopicEntry[] => {
            const matching = topics_matching(state, candidates, guess);
            if (guess === "") {
                return matching.toSorted((a, b) =>
                    strcmp(
                        without_resolved_prefix(a).toLowerCase(),
                        without_resolved_prefix(b).toLowerCase(),
                    ),
                );
            }
            return sorter(guess, matching, without_resolved_prefix);
        };
        const negated = last.operator === "topic" && last.negated;
        // One channel pill is enough.
        return [...pick(scoped), ...pick(others)].map((entry) =>
            topic_suggestion(entry, negated, channel_term === undefined),
        );
    };
}

function default_line(terms: readonly NarrowCanonicalTerm[]): string[] {
    return [...new Set(terms.map((term) => unparse_search_terms([term_to_suggestion(term)])))];
}

// The current view, to search within it, for an empty search bar.
export function current_narrow_lines(
    narrow: Narrow | undefined,
    context: NarrowTermContext,
): string[][] {
    if (narrow === undefined) {
        return [];
    }
    if (narrow.kind === "combined_feed") {
        return [["in:home"]];
    }
    const terms = narrow_to_terms(narrow, context.current_user_id);
    // A link may lead to a channel the user cannot see, which is
    // nothing to search within.
    const is_valid = terms.every(
        (term) => convert_suggestion_to_term(term_to_suggestion(term), context) !== undefined,
    );
    if (terms.length === 0 || !is_valid) {
        return [];
    }
    if (narrow.kind === "topic") {
        return [default_line([terms[0]!]), default_line(terms)];
    }
    if (narrow.kind === "dm") {
        return [["is:dm"], default_line(terms)];
    }
    return [default_line(terms)];
}

export type SearchSuggestionOptions = {
    // The terms of the search bar's pills.
    pill_terms: readonly NarrowCanonicalTerm[];
    // The search bar's text.
    text: string;
    // The current view, suggested first to search within, when the
    // search bar has no pills.
    narrow: Narrow | undefined;
    state: SearchSuggestionState;
    context: NarrowTermContext;
    // Who wrote lately, only asked for when suggesting people.
    get_recency: () => Recency;
    // Asks for a channel's topics, once, to suggest them.
    load_channel_topics: (channel_id: number) => void;
    // How many to suggest; as many as the web app unless given.
    limit?: number;
};

// The suggestion lines found so far, each a list of search strings,
// as the web app's Attacher: a line is added once.
type Lines = {
    result: string[][];
    push: (line: string[]) => void;
    attach_many: (suggestions: string[], base: string[]) => void;
};

function make_lines(): Lines {
    const result: string[][] = [];
    const seen = new Set<string>();
    const push = (line: string[]): void => {
        const search_string = line.filter((part) => part !== "").join(" ");
        if (!seen.has(search_string.toLowerCase())) {
            seen.add(search_string.toLowerCase());
            result.push(line);
        }
    };
    // A suggestion that adds a person to the last DM pill replaces it.
    const attach_many = (suggestions: string[], base: string[]): void => {
        const last_base = base.at(-1);
        for (const suggestion of suggestions) {
            const replaces_last =
                last_base !== undefined &&
                (suggestion.startsWith("dm:") || suggestion.startsWith("dm-including:")) &&
                suggestion.includes(last_base);
            push([...(replaces_last ? base.slice(0, -1) : base), suggestion]);
        }
    };
    return {result, push, attach_many};
}

function lines_result(lines: Lines, limit: number): string[] {
    return lines.result.slice(0, limit).map((line) => line.filter((part) => part !== "").join(" "));
}

// Suggestions about the user's own messages, which spectators have
// none of.
function account_filterers(state: SearchSuggestionState, filterers: Filterer[]): Filterer[] {
    return state.is_spectator ? [] : filterers;
}

function build_filterers(options: SearchSuggestionOptions, last: SearchTermSuggestion): Filterer[] {
    const {state, context} = options;
    const people = make_people_getter(state, options.get_recency, last);
    const current_channel_id = narrow_place(options.narrow).channel_id;
    return [
        // Before the people for a new pill: with a DM pill already
        // there, the user likely wants a group conversation.
        group_suggestions(state, options.get_recency, "dm"),
        group_suggestions(state, options.get_recency, "dm-including"),
        channels_filter_suggestions(state),
        operator_suggestions,
        is_filter_suggestions(state),
        ...account_filterers(state, [sent_by_me_suggestions(state)]),
        channel_suggestions(state, context),
        ...account_filterers(state, [person_suggestions(people, "dm")]),
        person_suggestions(people, "sender"),
        ...account_filterers(state, [
            person_suggestions(people, "dm-including"),
            person_suggestions(people, "mentions"),
        ]),
        topic_suggestions(
            state,
            options.get_recency,
            context,
            current_channel_id,
            options.load_channel_topics,
        ),
        has_filter_suggestions,
        date_suggestions,
    ];
}

// Matches for a channel or topic name with a space, such as "core
// team", split into those that start with it and the others.
type MultiWordMatches = {strong: string[]; weak: string[]};

function split_by_prefix<T>(
    items: T[],
    query: string,
    name: (item: T) => string,
    suggestion: (item: T) => string,
): MultiWordMatches {
    const strong: string[] = [];
    const weak: string[] = [];
    for (const item of items) {
        if (name(item).toLowerCase().startsWith(query.toLowerCase())) {
            strong.push(suggestion(item));
        } else {
            weak.push(suggestion(item));
        }
    }
    return {strong, weak};
}

function channel_multi_word_matches(
    options: SearchSuggestionOptions,
    prev: SearchTermSuggestion,
    prev_term: NarrowCanonicalTerm | undefined,
    words: string,
): MultiWordMatches {
    const {state, context} = options;
    // A channel named in full matches by its name; its id may also be
    // the start of a name, such as "15 test" for "channel:15 test".
    const channel_id = prev_term?.operator === "channel" ? prev_term.operand : undefined;
    const name = channel_id === undefined ? prev.operand : (context.channel_name(channel_id) ?? "");
    const query = `${name} ${words}`;
    const matches = (channels: Channel[], match_query: string): MultiWordMatches =>
        split_by_prefix(
            channels,
            match_query,
            (channel) => channel.name,
            (channel) => channel_suggestion(channel, prev.negated),
        );
    const {strong, weak} = matches(sorted_channel_matches(state, query), query);
    const literal_query = `${channel_id ?? prev.operand} ${words}`;
    if (literal_query === query) {
        return {strong, weak};
    }
    const literal = matches(channel_matches_for_id(state, literal_query), literal_query);
    return {strong: [...strong, ...literal.strong], weak: [...weak, ...literal.weak]};
}

function topic_multi_word_matches(
    options: SearchSuggestionOptions,
    query: string,
    negated: boolean,
    terms: readonly NarrowCanonicalTerm[],
): MultiWordMatches {
    const {state} = options;
    const channel_term = terms.find((term) => term.operator === "channel" && !term.negated);
    const scoped_channel_id =
        channel_term?.operator === "channel"
            ? channel_term.operand
            : narrow_place(options.narrow).channel_id;
    const {scoped, others} = gather_topic_entries(
        state,
        options.get_recency,
        scoped_channel_id,
        channel_term === undefined,
        negated_channel_ids(terms),
        options.load_channel_topics,
    );
    const entries = [scoped, others].flatMap((candidates) =>
        sorter(query, topics_matching(state, candidates, query), without_resolved_prefix),
    );
    // Ranked by the name without the resolved prefix, as sorted.
    return split_by_prefix(entries, query, without_resolved_prefix, (entry) =>
        topic_suggestion(entry, negated, channel_term === undefined),
    );
}

// Strong multi-word matches shown above the other readings of the
// text; the rest come after them.
const MAX_STRONG_MULTI_WORD_MATCHES_ABOVE_FREE_TEXT = 2;

// For a space in a channel: or topic: operand, such as "channel:core
// team", as the web app's
// get_suggestions_for_multi_word_channel_or_topic, in five tiers:
// 1. the first strong matches, names that start with all the text;
// 2. the words after the space as a new operator, such as has:link
//    for "channel:core h", if the operand before it is a channel;
// 3. the operand before the space, and the rest as a text search;
// 4. the other strong matches;
// 5. the weak matches, names that match all the text elsewhere.
function multi_word_suggestions(
    options: SearchSuggestionOptions,
    text_terms: SearchTermSuggestion[],
): string[] {
    const {context, limit = MAX_ITEMS} = options;
    const last = text_terms.at(-1)!;
    const prev = text_terms.at(-2)!;
    const terms_before_prev = [
        ...options.pill_terms,
        ...text_terms
            .slice(0, -2)
            .map((term) => convert_suggestion_to_term(term, context))
            .filter((term) => term !== undefined),
    ];
    const base_before_prev = default_line(terms_before_prev);
    const prev_term = convert_suggestion_to_term(prev, context);
    const terms_with_prev =
        prev_term === undefined ? terms_before_prev : [...terms_before_prev, prev_term];
    const base_with_prev = default_line(terms_with_prev);

    let matches: MultiWordMatches = {strong: [], weak: []};
    if (!matches_pattern(terms_before_prev, incompatible_patterns[prev.operator] ?? [])) {
        matches =
            prev.operator === "channel"
                ? channel_multi_word_matches(options, prev, prev_term, last.operand)
                : topic_multi_word_matches(
                      options,
                      `${prev.operand} ${last.operand}`,
                      prev.negated,
                      terms_before_prev,
                  );
    }

    const lines = make_lines();
    const above = matches.strong.slice(0, MAX_STRONG_MULTI_WORD_MATCHES_ABOVE_FREE_TEXT);
    for (const suggestion of above) {
        lines.push([...base_before_prev, suggestion]);
    }
    if (prev_term !== undefined) {
        const new_operator_filterers: Filterer[] = [
            operator_suggestions,
            is_filter_suggestions(options.state),
            ...account_filterers(options.state, [sent_by_me_suggestions(options.state)]),
            has_filter_suggestions,
        ];
        for (const filterer of new_operator_filterers) {
            for (const suggestion of filterer(last, terms_with_prev)) {
                lines.push([...base_with_prev, suggestion]);
            }
        }
    }
    lines.push([...base_with_prev, last.operand]);
    for (const suggestion of [
        ...matches.strong.slice(MAX_STRONG_MULTI_WORD_MATCHES_ABOVE_FREE_TEXT),
        ...matches.weak,
    ]) {
        lines.push([...base_before_prev, suggestion]);
    }
    // Then the rest, such as the channel's topics, for the operand
    // before the space and a text search.
    for (const filterer of build_filterers(options, last)) {
        if (lines.result.length < limit) {
            lines.attach_many(filterer(last, terms_with_prev), base_with_prev);
        }
    }
    return lines_result(lines, limit);
}

// The search strings to suggest, best first.
export function get_search_suggestions(options: SearchSuggestionOptions): string[] {
    const {state, context, limit = MAX_ITEMS} = options;
    const text_terms = parse_search_string(options.text);
    const last_text_term = text_terms.at(-1);
    const previous_text_term = text_terms.at(-2);
    if (
        last_text_term?.operator === "search" &&
        (previous_text_term?.operator === "channel" || previous_text_term?.operator === "topic")
    ) {
        return multi_word_suggestions(options, text_terms);
    }

    let last: SearchTermSuggestion = last_text_term ?? {
        operator: "",
        operand: "",
        negated: false,
    };
    // For anyone with "is:private" in their muscle memory.
    if (last.operator === "is" && last.operand.toLowerCase() === "private") {
        last = {...last, operand: "dm"};
    }
    let preceding = text_terms.slice(0, -1);

    // "sender:Ted Sm" is one person, not sender:Ted and a search, even
    // if someone is called just Ted.
    const previous = preceding.at(-1);
    if (
        last.operator === "search" &&
        previous !== undefined &&
        (previous.operator === "sender" ||
            previous.operator === "dm" ||
            previous.operator === "dm-including" ||
            previous.operator === "mentions")
    ) {
        const operand = `${previous.operand} ${last.operand}`;
        if (
            convert_suggestion_to_term(previous, context) === undefined ||
            Object.values(state.users).some(person_matcher(operand))
        ) {
            last = {...previous, operand};
            preceding = preceding.slice(0, -1);
        }
    }

    const valid_preceding = preceding
        .map((term) => convert_suggestion_to_term(term, context))
        .filter((term) => term !== undefined);
    const base_terms = [...options.pill_terms, ...valid_preceding];
    const base = default_line(base_terms);

    const lines = make_lines();
    const query_is_empty = options.pill_terms.length === 0 && text_terms.length === 0;
    if (query_is_empty) {
        for (const line of current_narrow_lines(options.narrow, context)) {
            lines.push(line);
        }
    }

    const last_term = convert_suggestion_to_term(last, context);
    if (last.operator === "search") {
        lines.push([...base, last.operand]);
    } else if (
        last_term !== undefined &&
        preceding.length === valid_preceding.length &&
        text_terms.length > 0
    ) {
        lines.push(default_line([...base_terms, last_term]));
    }

    // They have no operands to suggest, so say what to type.
    if (
        (last.operator === "near" || last.operator === "id" || last.operator === "with") &&
        last.operand === ""
    ) {
        lines.push([...base, unparse_search_terms([last])]);
    }

    for (const filterer of build_filterers(options, last)) {
        if (lines.result.length >= limit) {
            break;
        }
        lines.attach_many(filterer(last, base_terms), base);
    }
    return lines_result(lines, limit);
}
