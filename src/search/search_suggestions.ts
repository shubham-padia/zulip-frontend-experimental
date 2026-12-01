// Suggestions of the search bar, as zulip/zulip's
// web/src/search_suggestion.ts makes them (Apache-2.0). Each one is
// a search string, the pills and text it stands for, such as
// "channel:9 topic:lunch": the completion of what the user typed,
// added to the pills already in the search bar.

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
import {display_parts} from "../resolved_topic.ts";
import {dm_conversation_key} from "../state/dm_conversations.ts";
import type {AppState, User} from "../state/types.ts";
import {MAX_ITEMS, build_recency, compare_users_for_dms} from "../typeahead/people_ranking.ts";
import {query_matches_person} from "../typeahead/person_suggestions.ts";
import {sorter, strcmp, triage} from "../typeahead/typeahead.ts";
import {get_final_topic_display_name} from "../typeahead/typeahead_helper.ts";

export type SearchSuggestionState = Pick<
    AppState,
    | "channels"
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

function matches_pattern(terms: readonly NarrowCanonicalTerm[], patterns: TermPattern[]): boolean {
    return patterns.some((pattern) =>
        terms.some(
            (term) =>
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
        const has_web_public = Object.values(state.channels).some(
            (channel) => channel.is_web_public,
        );
        return special_filter_suggestions(
            last,
            compatible(terms, [
                "channels:public",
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
    // The old names find the operators too.
    const legacy_names: Partial<Record<NarrowOperator, string[]>> =
        last.operator === ""
            ? {channels: ["streams"], channel: ["stream"]}
            : {channels: ["streams"], channel: ["stream"], dm: ["pm-with"], sender: ["from"]};
    const typed = negated ? last.operand.slice(1) : last.operand;
    return choices
        .filter((choice) => !matches_pattern(terms, incompatible_patterns[choice] ?? []))
        .filter((choice) =>
            [choice, ...(legacy_names[choice] ?? [])].some((name) => phrase_match(typed, name)),
        )
        .map((operator) => unparse_search_terms([{operator, operand: "", negated}], true));
}

function is_filter_suggestions(last: SearchTermSuggestion, terms: NarrowCanonicalTerm[]): string[] {
    const suggestions = compatible(terms, [
        "is:dm",
        "is:starred",
        "is:mentioned",
        "is:followed",
        "is:alerted",
        "is:unread",
        "is:muted",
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
        result.push(unparse_search_terms([{operator: "is", operand: "dm", negated: last.negated}]));
    }
    return result;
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

function channel_suggestions(state: SearchSuggestionState): Filterer {
    return (last, terms) => {
        if (
            (last.operator !== "channel" && last.operator !== "search" && last.operator !== "") ||
            matches_pattern(terms, incompatible_patterns["channel"]!)
        ) {
            return [];
        }
        const channels = Object.values(state.channels).toSorted((a, b) => strcmp(a.name, b.name));
        return triage(last.operand, channels, (channel) => channel.name).matches.map((channel) =>
            unparse_search_terms([
                {operator: "channel", operand: String(channel.stream_id), negated: last.negated},
            ]),
        );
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
        return people().map((person) => {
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

function make_people_getter(
    state: SearchSuggestionState,
    last: SearchTermSuggestion,
): () => User[] {
    let people: User[] | undefined;
    return () => {
        if (people !== undefined) {
            return people;
        }
        const query = last.operator === "is" && last.operand === "dm" ? "" : last.operand;
        const recency = build_recency(state);
        people = Object.values(state.users)
            .filter(
                (user) =>
                    user.is_active && query_matches_person(query.trim(), {type: "user", user}),
            )
            .toSorted((a, b) => compare_users_for_dms(a, b, recency, query));
        return people;
    };
}

const MAX_GROUP_PEOPLE = 15;

// With a dm: or dm-including: pill last, the people to add to it,
// as the web app's get_group_suggestions: by how recently the
// conversation they would make had messages, then as for a DM.
function group_suggestions(
    state: SearchSuggestionState,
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
        const recency = build_recency(state);
        const group_message_id = (user_id: number): number =>
            state.recent_dm_conversations[
                dm_conversation_key([...existing, user_id], state.current_user_id)
            ] ?? 0;
        return Object.values(state.users)
            .filter(
                (user) =>
                    user.is_active &&
                    user.user_id !== state.current_user_id &&
                    !existing.includes(user.user_id) &&
                    (query === "" || query_matches_person(query, {type: "user", user})),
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

function topic_suggestions(
    state: SearchSuggestionState,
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
        const excluded = new Set(
            terms
                .filter((term) => term.operator === "channel" && term.negated)
                .map((term) => Number(term.operand)),
        );
        const entries = (id: number): TopicEntry[] =>
            (state.topics[id] ?? []).map((summary) => ({channel_id: id, topic: summary.topic}));
        const scoped =
            channel_id !== undefined && !excluded.has(channel_id) ? entries(channel_id) : [];
        if (channel_id !== undefined) {
            load_channel_topics(channel_id);
        }
        const others = other_channels
            ? Object.values(state.channels)
                  .map((channel) => channel.stream_id)
                  .filter((id) => id !== channel_id && !excluded.has(id))
                  .flatMap((id) => entries(id))
            : [];
        const pick = (candidates: TopicEntry[]): TopicEntry[] => {
            if (guess === "") {
                return candidates
                    .slice(0, MAX_TOPICS)
                    .toSorted((a, b) =>
                        without_resolved_prefix(a)
                            .toLowerCase()
                            .localeCompare(without_resolved_prefix(b).toLowerCase()),
                    );
            }
            const matching = candidates
                .filter((entry) =>
                    phrase_match(guess, get_final_topic_display_name(entry.topic, state.realm)),
                )
                .slice(0, MAX_TOPICS);
            return sorter(guess, matching, without_resolved_prefix);
        };
        const negated = last.operator === "topic" && last.negated;
        return [...pick(scoped), ...pick(others)].map((entry) => {
            const suggestion: SearchTermSuggestion[] = [
                {operator: "topic", operand: entry.topic, negated},
            ];
            // One channel pill is enough.
            if (channel_term === undefined) {
                suggestion.unshift({
                    operator: "channel",
                    operand: String(entry.channel_id),
                    negated: false,
                });
            }
            return unparse_search_terms(suggestion);
        });
    };
}

function default_line(terms: readonly NarrowCanonicalTerm[]): string[] {
    return [...new Set(terms.map((term) => unparse_search_terms([term_to_suggestion(term)])))];
}

// The current view, to search within it, for an empty search bar.
function current_narrow_lines(narrow: Narrow | undefined, current_user_id: number): string[][] {
    if (narrow === undefined) {
        return [];
    }
    const terms = narrow_to_terms(narrow, current_user_id);
    if (terms.length === 0) {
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
    // Asks for a channel's topics, once, to suggest them.
    load_channel_topics: (channel_id: number) => void;
};

// The search strings to suggest, best first.
export function get_search_suggestions(options: SearchSuggestionOptions): string[] {
    const {state, context} = options;
    const text_terms = parse_search_string(options.text);
    let last: SearchTermSuggestion = text_terms.at(-1) ?? {
        operator: "",
        operand: "",
        negated: false,
    };
    let preceding = text_terms.slice(0, -1);

    // "sender:Ted Sm" is one person, not sender:Ted and a search.
    const previous = preceding.at(-1);
    if (
        last.operator === "search" &&
        previous !== undefined &&
        (previous.operator === "sender" ||
            previous.operator === "dm" ||
            previous.operator === "dm-including" ||
            previous.operator === "mentions" ||
            previous.operator === "channel" ||
            previous.operator === "topic") &&
        convert_suggestion_to_term(previous, context) === undefined
    ) {
        last = {...previous, operand: `${previous.operand} ${last.operand}`};
        preceding = preceding.slice(0, -1);
    }

    const valid_preceding = preceding
        .map((term) => convert_suggestion_to_term(term, context))
        .filter((term) => term !== undefined);
    const base_terms = [...options.pill_terms, ...valid_preceding];
    const base = default_line(base_terms);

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
    const attach_many = (suggestions: string[], line_base: string[]): void => {
        const last_base = line_base.at(-1);
        for (const suggestion of suggestions) {
            const replaces_last =
                last_base !== undefined &&
                (suggestion.startsWith("dm:") || suggestion.startsWith("dm-including:")) &&
                suggestion.includes(last_base);
            push([...(replaces_last ? line_base.slice(0, -1) : line_base), suggestion]);
        }
    };

    const query_is_empty = options.pill_terms.length === 0 && text_terms.length === 0;
    if (query_is_empty) {
        for (const line of current_narrow_lines(options.narrow, state.current_user_id)) {
            push(line);
        }
    }

    const last_term = convert_suggestion_to_term(last, context);
    if (last.operator === "search") {
        push([...base, last.operand]);
    } else if (
        last_term !== undefined &&
        preceding.length === valid_preceding.length &&
        text_terms.length > 0
    ) {
        push(default_line([...base_terms, last_term]));
    }

    const people = make_people_getter(state, last);
    const current_channel_id =
        options.narrow?.kind === "channel" || options.narrow?.kind === "topic"
            ? options.narrow.channel_id
            : undefined;
    const filterers: Filterer[] = [
        // Before the people for a new pill: with a DM pill already
        // there, the user likely wants a group conversation.
        group_suggestions(state, "dm"),
        group_suggestions(state, "dm-including"),
        channels_filter_suggestions(state),
        operator_suggestions,
        is_filter_suggestions,
        sent_by_me_suggestions(state),
        channel_suggestions(state),
        person_suggestions(people, "dm"),
        person_suggestions(people, "sender"),
        person_suggestions(people, "dm-including"),
        person_suggestions(people, "mentions"),
        topic_suggestions(state, context, current_channel_id, options.load_channel_topics),
        has_filter_suggestions,
    ];
    for (const filterer of filterers) {
        if (result.length >= MAX_ITEMS) {
            break;
        }
        attach_many(filterer(last, base_terms), base);
    }
    return result.slice(0, MAX_ITEMS).map((line) => line.filter((part) => part !== "").join(" "));
}
