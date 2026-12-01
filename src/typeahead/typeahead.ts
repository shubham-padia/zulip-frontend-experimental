// How typeaheads match a query against names, and rank the matches.
// Ported from zulip/zulip's web/src/typeahead.ts (Apache-2.0), so
// that suggestions come in the same order as in the Zulip web app.

export function remove_diacritics(s: string): string {
    return s.normalize("NFKD").replaceAll(/\p{M}/gu, "");
}

export function contains_diacritics(s: string): boolean {
    return remove_diacritics(s) !== s;
}

function escape_regexp(s: string): string {
    return s.replaceAll(/[$()*+.?[\\\]^{|}-]/g, String.raw`\$&`);
}

// When "abc " is typed in a contenteditable field, the space can
// be a no-break space (U+00A0), which would match nothing.
export function clean_query_lowercase(query: string): string {
    return query.toLowerCase().replaceAll("\u{A0}", " ");
}

// Whether a query matches a source string, such as a user's name.
// A query of one token matches anywhere in the string. A query with
// split_char in it must match from the start of a token: for
// "ab cd ef", "ab c" and "cd ef" match, but "b cd ef" does not.
export function query_matches_string_in_order_assume_canonicalized(
    query: string,
    source_str: string,
    split_char: string,
    match_prefix = false,
): boolean {
    if (!query.includes(split_char) && !match_prefix) {
        return source_str.includes(query);
    }
    return source_str.startsWith(query) || source_str.includes(split_char + query);
}

export function query_matches_string_in_order(
    query: string,
    source_str: string,
    split_char: string,
    should_remove_diacritics: boolean,
): boolean {
    let source = source_str.toLowerCase();
    if (should_remove_diacritics) {
        source = remove_diacritics(source);
    }
    return query_matches_string_in_order_assume_canonicalized(
        query.toLowerCase(),
        source,
        split_char,
    );
}

// Space, hyphen, underscore and slash start a word.
export const word_boundary_chars = " _/-";

export type TriageResult<T> = {
    exact_matches: T[];
    // Only filled when the query has diacritics: items whose lower
    // case form starts with the lower case query, diacritics kept.
    begins_with_case_insensitive_diacritic_matches: T[];
    begins_with_case_sensitive_matches: T[];
    begins_with_case_insensitive_matches: T[];
    word_boundary_matches: T[];
    no_matches: T[];
};

// Splits objects by how well one of their strings matches the
// query. A query with diacritics also matches after removing them
// from both sides, so "gaë" matches "Gael", below "Gaël". A query
// without diacritics does not: "a" does not prefix-match "Ądam".
export function triage_raw<T>(
    query: string,
    objs: readonly T[],
    get_items: (x: T) => string[],
): TriageResult<T> {
    const result: TriageResult<T> = {
        exact_matches: [],
        begins_with_case_insensitive_diacritic_matches: [],
        begins_with_case_sensitive_matches: [],
        begins_with_case_insensitive_matches: [],
        word_boundary_matches: [],
        no_matches: [],
    };
    const lower_query = query.toLowerCase();
    const stripped_query = remove_diacritics(lower_query);
    const query_has_diacritics = lower_query !== stripped_query;
    const word_boundary_regex = new RegExp(`[${word_boundary_chars}]${escape_regexp(lower_query)}`);
    const stripped_word_boundary_regex = new RegExp(
        `[${word_boundary_chars}]${escape_regexp(stripped_query)}`,
    );

    for (const obj of objs) {
        const items = get_items(obj);
        const lower_items = items.map((item) => item.toLowerCase());
        if (lower_items.includes(lower_query)) {
            result.exact_matches.push(obj);
        } else if (
            query_has_diacritics &&
            lower_items.some((item) => item.startsWith(lower_query))
        ) {
            result.begins_with_case_insensitive_diacritic_matches.push(obj);
        } else if (items.some((item) => item.startsWith(query))) {
            result.begins_with_case_sensitive_matches.push(obj);
        } else if (
            lower_items.some((item) => item.startsWith(lower_query)) ||
            (query_has_diacritics &&
                lower_items.some((item) => remove_diacritics(item).startsWith(stripped_query)))
        ) {
            result.begins_with_case_insensitive_matches.push(obj);
        } else if (
            lower_items.some((item) => word_boundary_regex.test(item)) ||
            (query_has_diacritics &&
                lower_items.some((item) =>
                    stripped_word_boundary_regex.test(remove_diacritics(item)),
                ))
        ) {
            result.word_boundary_matches.push(obj);
        } else {
            result.no_matches.push(obj);
        }
    }
    return result;
}

export function triage<T>(
    query: string,
    objs: readonly T[],
    get_item: (x: T) => string,
    sorting_comparator?: (a: T, b: T) => number,
): {matches: T[]; rest: T[]} {
    const result = triage_raw(query, objs, (x) => [get_item(x)]);
    const sort = (items: T[]): T[] =>
        sorting_comparator === undefined ? items : items.toSorted(sorting_comparator);
    const beginning_matches = [
        ...result.begins_with_case_sensitive_matches,
        ...result.begins_with_case_insensitive_matches,
    ];
    return {
        matches: [
            ...sort(result.exact_matches),
            ...sort(result.begins_with_case_insensitive_diacritic_matches),
            ...sort(beginning_matches),
            ...sort(result.word_boundary_matches),
        ],
        rest: sort(result.no_matches),
    };
}

// Matches first, best first, then the rest.
export function sorter<T>(query: string, objs: readonly T[], get_item: (x: T) => string): T[] {
    const results = triage(query, objs, get_item);
    return [...results.matches, ...results.rest];
}

// Zulip's util.strcmp: a locale-aware comparison.
const collator = new Intl.Collator();
export function strcmp(a: string, b: string): number {
    return collator.compare(a, b);
}
