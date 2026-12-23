// What the search bar holds for the terms of a search.

import type {NarrowCanonicalTerm, SearchTermSuggestion} from "../narrow_terms.ts";
import {same_terms, unparse_search_terms} from "../narrow_terms.ts";

// The pills of the search bar, and the text after them.
export type SearchContents = {pills: NarrowCanonicalTerm[]; text: string};

export const empty_contents: SearchContents = {pills: [], text: ""};

// The pills and text for terms, as the web app's
// set_search_bar_contents: free text stays text, as does a term that
// is not valid, or an operator still to fill in at the end. "topic:"
// is one only when picked as an operator; else it is the general chat.
export function contents_from_suggestions(
    suggestions: readonly SearchTermSuggestion[],
    to_term: (suggestion: SearchTermSuggestion) => NarrowCanonicalTerm | undefined,
    picked_topic_operator = false,
): SearchContents & {has_invalid: boolean} {
    const pills: NarrowCanonicalTerm[] = [];
    const search_texts: string[] = [];
    const invalid_texts: string[] = [];
    let partial = "";
    for (const [index, suggestion] of suggestions.entries()) {
        const text = unparse_search_terms([suggestion]);
        if (
            index === suggestions.length - 1 &&
            suggestion.operator !== "search" &&
            suggestion.operand === "" &&
            text.endsWith(":") &&
            (suggestion.operator !== "topic" || picked_topic_operator)
        ) {
            partial = text;
            continue;
        }
        if (suggestion.operator === "search") {
            search_texts.push(text);
            continue;
        }
        const term = to_term(suggestion);
        if (term === undefined) {
            invalid_texts.push(text);
        } else if (pills.every((pill) => !same_terms([pill], [term]))) {
            pills.push(term);
        }
    }
    return {
        pills,
        text: [...search_texts, ...invalid_texts, ...(partial === "" ? [] : [partial])].join(" "),
        has_invalid: invalid_texts.length > 0,
    };
}
