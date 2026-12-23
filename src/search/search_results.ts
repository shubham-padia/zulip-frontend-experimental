// The suggestions of the search window, in groups by what they lead
// to, such as topics or people.

import type {NarrowTermContext} from "../narrow_terms.ts";
import {convert_suggestion_to_term, parse_search_string} from "../narrow_terms.ts";
import {MAX_ITEMS} from "../typeahead/people_ranking.ts";

import type {TypedText} from "./suggestion_descriptions.ts";

export type SearchGroupKind =
    // The current view, to search in it.
    "current_view" | "topics" | "channels" | "people" | "filters" | "messages";

export type SearchGroup = {
    kind: SearchGroupKind;
    // Search strings, as get_search_suggestions gives them.
    suggestions: string[];
    // How many more there are.
    hidden_count: number;
};

// What the user can pick in the list.
export type SearchOption =
    | {kind: "suggestion"; search_string: string}
    // Shows the rest of the group.
    | {kind: "show_more"; group_kind: SearchGroupKind; count: number};

// A suggestion that is one place or person, rather than a search.
export type SearchDestination =
    | {kind: "topic"; channel_id: number; topic: string}
    | {kind: "channel"; channel_id: number}
    | {
          kind: "person";
          user_id: number;
          operator: "dm" | "dm-including" | "sender" | "mentions";
      };

export function search_destination(
    search_string: string,
    context: NarrowTermContext,
    typed: TypedText,
): SearchDestination | undefined {
    const suggestions = parse_search_string(search_string);
    const terms = suggestions.map((suggestion) => convert_suggestion_to_term(suggestion, context));
    const [first, second] = terms;
    if (first === undefined || terms.length > 2 || terms.some((term) => term?.negated)) {
        return undefined;
    }
    if (terms.length === 2) {
        // "topic:" is the general chat, but not while it is the
        // operator that is suggested.
        return first.operator === "channel" &&
            second?.operator === "topic" &&
            !(second.operand === "" && typed.ends_in_topic_operator)
            ? {kind: "topic", channel_id: first.operand, topic: second.operand}
            : undefined;
    }
    switch (first.operator) {
        case "channel":
            return {kind: "channel", channel_id: first.operand};
        case "sender":
        case "mentions":
            return {kind: "person", user_id: first.operand, operator: first.operator};
        case "dm":
        case "dm-including": {
            const [user_id, ...others] = first.operand;
            return user_id === undefined || others.length > 0
                ? undefined
                : {kind: "person", user_id, operator: first.operator};
        }
    }
    return undefined;
}

function group_kind(search_string: string, typed: TypedText): SearchGroupKind {
    const last = parse_search_string(search_string).at(-1);
    switch (last?.operator) {
        case "search":
            return "messages";
        case "topic":
            return last.operand === "" && typed.ends_in_topic_operator ? "filters" : "topics";
        case "channel":
            return last.operand === "" ? "filters" : "channels";
        case "dm":
        case "dm-including":
        case "sender":
        case "mentions":
            return last.operand === "" ? "filters" : "people";
    }
    return "filters";
}

const place_order: SearchGroupKind[] = ["topics", "channels", "people", "filters", "messages"];

// With all kinds of results for a word, each has a few rows at first.
const MAX_GROUP_ROWS = 4;

export function group_suggestions_by_kind(options: {
    // Best first.
    suggestions: readonly string[];
    // Those that are the current view, to search in it.
    current_view: ReadonlySet<string>;
    typed: TypedText;
    // Whether the user looks for words alone, without pills or
    // operators.
    is_plain_text: boolean;
    // The groups to show all of.
    expanded: ReadonlySet<SearchGroupKind>;
}): SearchGroup[] {
    const {typed, current_view, is_plain_text, expanded} = options;
    const groups = Map.groupBy(options.suggestions, (search_string) =>
        current_view.has(search_string) ? "current_view" : group_kind(search_string, typed),
    );
    // A word likely names a place to go to. Otherwise the best
    // suggestion comes first, as in the web app.
    const kinds = is_plain_text ? place_order : groups.keys().toArray();
    return kinds
        .map((kind) => {
            const all = groups.get(kind) ?? [];
            const is_cut = is_plain_text && !expanded.has(kind) && all.length > MAX_GROUP_ROWS + 1;
            const suggestions = all.slice(0, is_cut ? MAX_GROUP_ROWS : MAX_ITEMS);
            return {
                kind,
                suggestions,
                hidden_count: is_cut ? Math.min(all.length, MAX_ITEMS) - MAX_GROUP_ROWS : 0,
            };
        })
        .filter((group) => group.suggestions.length > 0);
}

export function group_options(group: SearchGroup): SearchOption[] {
    const options: SearchOption[] = group.suggestions.map((search_string) => ({
        kind: "suggestion",
        search_string,
    }));
    return group.hidden_count === 0
        ? options
        : [...options, {kind: "show_more", group_kind: group.kind, count: group.hidden_count}];
}

// The text, split into what the query matches, the starts of words,
// and the rest.
export function split_matches(text: string, query: string): {text: string; matches: boolean}[] {
    const query_words = query
        .toLowerCase()
        .split(/\s+/)
        .filter((word) => word !== "");
    const parts: {text: string; matches: boolean}[] = [];
    // Separators, such as spaces, are parts of their own.
    for (const word of text.split(/([\s"#()/[\]_-]+)/)) {
        const match = Math.max(
            0,
            ...query_words
                .filter((query_word) => word.toLowerCase().startsWith(query_word))
                .map((query_word) => query_word.length),
        );
        if (match > 0) {
            parts.push({text: word.slice(0, match), matches: true});
        }
        if (match < word.length) {
            parts.push({text: word.slice(match), matches: false});
        }
    }
    return parts;
}
