// Finding emoji by name for the compose typeahead and the emoji
// picker's search, as in zulip/zulip's web/src/typeahead.ts and
// emoji_picker.ts (Apache-2.0).

import {emoji_code_to_text} from "../rendered_markdown/emoji.ts";
import {
    clean_query_lowercase,
    contains_diacritics,
    query_matches_string_in_order,
    triage,
} from "../typeahead/typeahead.ts";

import type {EmojiData, EmojiDict} from "./emoji_data.ts";

// An emoji under one of its names.
export type EmojiSuggestion = {emoji_name: string; emoji: EmojiDict};

// An emoji the user uses often, by its reaction type and code.
export type EmojiItem = {emoji_type: string; emoji_code: string};

// Emoji that typeaheads and the picker favor: +1, tada,
// slight_smile, heart, working_on_it and octopus. The web app picked
// them by hand.
export const popular_emojis: EmojiItem[] = [
    "1f44d",
    "1f389",
    "1f642",
    "2764",
    "1f6e0",
    "1f419",
].map((emoji_code) => ({emoji_type: "unicode_emoji", emoji_code}));

// Every emoji under each of its names, as the compose typeahead
// offers them.
export function get_emoji_collection(data: EmojiData): EmojiSuggestion[] {
    return data.categories.flatMap((category) =>
        category.emojis.flatMap((emoji) =>
            emoji.aliases.map((emoji_name) => ({emoji_name, emoji})),
        ),
    );
}

export function get_emoji_matcher(raw_query: string): (suggestion: EmojiSuggestion) => boolean {
    const query = clean_query_lowercase(raw_query.replaceAll(" ", "_"));
    const should_remove_diacritics = !contains_diacritics(query);
    return (suggestion) =>
        (!suggestion.emoji.is_realm_emoji &&
            emoji_code_to_text(suggestion.emoji.emoji_code) === query) ||
        query_matches_string_in_order(query, suggestion.emoji_name, "_", should_remove_diacritics);
}

// Whether an emoji is one that the user uses often, under a name with a
// word that starts with the query.
export function make_frequently_used_matcher(
    raw_query: string,
    frequently_used: readonly EmojiItem[],
): (suggestion: EmojiSuggestion) => boolean {
    const query = raw_query.replaceAll(" ", "_").toLowerCase();
    const popular_codes = new Set(frequently_used.map((item) => item.emoji_code));
    return ({emoji, emoji_name}) =>
        !emoji.is_realm_emoji &&
        popular_codes.has(emoji.emoji_code) &&
        emoji_name
            .toLowerCase()
            .split("_")
            .some((piece) => piece.startsWith(query));
}

// Exact name matches first, then emoji the user uses often whose name
// has a word starting with the query, then the rest by how well they
// match, custom emoji first in each group. Each emoji appears once,
// and a Unicode emoji that a custom emoji's name hides not at all.
export function sort_emojis<T extends EmojiSuggestion>(
    objs: readonly T[],
    raw_query: string,
    frequently_used: readonly EmojiItem[],
): T[] {
    const query = raw_query.replaceAll(" ", "_").toLowerCase();
    const is_popular = make_frequently_used_matcher(raw_query, frequently_used);
    const realm_emoji_names = new Set(
        objs.filter((obj) => obj.emoji.is_realm_emoji).map((obj) => obj.emoji_name),
    );

    const perfect_matches = objs.filter((obj) => obj.emoji_name === query);
    const others = objs.filter((obj) => obj.emoji_name !== query);
    const popular_matches = others.filter((obj) => is_popular(obj));
    const triaged = triage(
        query,
        others.filter((obj) => !is_popular(obj)),
        (obj) => obj.emoji_name,
    );
    const realm_first = (emojis: T[]): T[] => [
        ...emojis.filter((obj) => obj.emoji.is_realm_emoji),
        ...emojis.filter((obj) => !obj.emoji.is_realm_emoji),
    ];

    const seen_codes = new Set<string>();
    const results: T[] = [];
    for (const obj of [
        ...perfect_matches,
        ...popular_matches,
        ...realm_first(triaged.matches),
        ...realm_first(triaged.rest),
    ]) {
        if (obj.emoji.is_realm_emoji) {
            results.push(obj);
        } else if (
            !seen_codes.has(obj.emoji.emoji_code) &&
            !realm_emoji_names.has(obj.emoji_name)
        ) {
            seen_codes.add(obj.emoji.emoji_code);
            results.push(obj);
        }
    }
    return results;
}

// The emoji picker's search: emoji with a name holding every word of
// the query, or whose character the query holds.
export function search_emojis(
    data: EmojiData,
    raw_query: string,
    frequently_used: readonly EmojiItem[],
): EmojiSuggestion[] {
    const query = raw_query.trim().toLowerCase();
    const search_terms = query.split(" ");
    const results: EmojiSuggestion[] = [];
    for (const category of data.categories) {
        for (const emoji of category.emojis) {
            const alias = emoji.aliases.find((name) =>
                search_terms.every((term) => name.includes(term)),
            );
            if (alias !== undefined) {
                results.push({emoji_name: alias, emoji});
            }
            const text = emoji.is_realm_emoji ? undefined : emoji_code_to_text(emoji.emoji_code);
            if (text !== undefined && query.includes(text)) {
                results.push({emoji_name: emoji.name, emoji});
            }
        }
    }
    return sort_emojis(results, query, frequently_used);
}
