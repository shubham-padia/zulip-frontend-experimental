import {describe, expect, it} from "vitest";

import {
    clean_query_lowercase,
    contains_diacritics,
    last_prefix_match,
    query_matches_string_in_any_order,
    query_matches_string_in_order,
    query_matches_string_in_order_assume_canonicalized,
    remove_diacritics,
    sorter,
    strcmp,
    triage,
    triage_raw,
} from "../../src/typeahead/typeahead.ts";

describe("diacritics", () => {
    it("removes combining marks", () => {
        expect(remove_diacritics("Gaël Ądam")).toBe("Gael Adam");
        expect(contains_diacritics("Gaël")).toBe(true);
        expect(contains_diacritics("Gael")).toBe(false);
    });
});

describe("clean_query_lowercase", () => {
    it("lowers the case and turns no-break spaces into spaces", () => {
        expect(clean_query_lowercase("Ab\u{A0}C")).toBe("ab c");
    });
});

describe("query_matches_string_in_order", () => {
    it("matches one token anywhere", () => {
        expect(query_matches_string_in_order("ell", "Othello", " ", false)).toBe(true);
        expect(query_matches_string_in_order("xyz", "Othello", " ", false)).toBe(false);
    });

    it("matches a query with spaces from the start of a word", () => {
        expect(query_matches_string_in_order("ab c", "ab cd ef", " ", false)).toBe(true);
        expect(query_matches_string_in_order("cd ef", "ab cd ef", " ", false)).toBe(true);
        expect(query_matches_string_in_order("b cd", "ab cd ef", " ", false)).toBe(false);
    });

    it("removes diacritics from the source when asked", () => {
        expect(query_matches_string_in_order("gael", "Gaël", " ", true)).toBe(true);
        expect(query_matches_string_in_order("gael", "Gaël", " ", false)).toBe(false);
    });

    it("matches only word starts with match_prefix", () => {
        expect(
            query_matches_string_in_order_assume_canonicalized("ham", "king hamlet", " ", true),
        ).toBe(true);
        expect(
            query_matches_string_in_order_assume_canonicalized("aml", "king hamlet", " ", true),
        ).toBe(false);
    });
});

describe("query_matches_string_in_any_order", () => {
    it("matches the starts of words, in any order", () => {
        expect(query_matches_string_in_any_order("lunch den", "Denmark lunch", " ")).toBe(true);
        expect(query_matches_string_in_any_order("LUN", "denmark lunch", " ")).toBe(true);
        expect(query_matches_string_in_any_order("unch", "denmark lunch", " ")).toBe(false);
        expect(query_matches_string_in_any_order("cafe", "Verona café", " ")).toBe(true);
    });

    it("needs a different source word for each search word", () => {
        expect(query_matches_string_in_any_order("ab a", "abc xyz", " ")).toBe(false);
        expect(query_matches_string_in_any_order("ab a", "abc axe", " ")).toBe(true);
        expect(query_matches_string_in_any_order("a b c", "ab", " ")).toBe(false);
    });

    it("ignores repeated separators", () => {
        expect(query_matches_string_in_any_order("  lunch  ", "denmark  lunch", " ")).toBe(true);
    });
});

describe("last_prefix_match", () => {
    it("finds the last sorted word with the prefix", () => {
        expect(last_prefix_match("ab", ["a", "ab", "abc", "b"])).toBe(2);
        expect(last_prefix_match("c", ["a", "ab", "abc", "b"])).toBe(null);
    });
});

describe("triage", () => {
    const names = ["Alice", "alfred", "Bob Al", "al", "Cal", "Al-Tariq", "Zed"];

    it("splits by match quality", () => {
        const result = triage_raw("Al", names, (name) => [name]);
        expect(result.exact_matches).toEqual(["al"]);
        expect(result.begins_with_case_sensitive_matches).toEqual(["Alice", "Al-Tariq"]);
        expect(result.begins_with_case_insensitive_matches).toEqual(["alfred"]);
        expect(result.word_boundary_matches).toEqual(["Bob Al"]);
        expect(result.no_matches).toEqual(["Cal", "Zed"]);
        expect(result.begins_with_case_insensitive_diacritic_matches).toEqual([]);
    });

    it("ranks a query with diacritics above stripped matches", () => {
        const result = triage_raw("gaë", ["Gael", "Gaël", "x gael", "Le Gaëlle"], (name) => [name]);
        expect(result.begins_with_case_insensitive_diacritic_matches).toEqual(["Gaël"]);
        expect(result.begins_with_case_insensitive_matches).toEqual(["Gael"]);
        expect(result.word_boundary_matches).toEqual(["x gael", "Le Gaëlle"]);
    });

    it("does not strip diacritics for a plain query", () => {
        const result = triage_raw("a", ["Ądam"], (name) => [name]);
        expect(result.no_matches).toEqual(["Ądam"]);
    });

    it("escapes regular expression characters in the query", () => {
        const result = triage_raw("c++", ["x c++", "cxx"], (name) => [name]);
        expect(result.word_boundary_matches).toEqual(["x c++"]);
    });

    it("keeps matches first and sorts each group with a comparator", () => {
        expect(triage("al", names, (name) => name)).toEqual({
            matches: ["al", "alfred", "Alice", "Al-Tariq", "Bob Al"],
            rest: ["Cal", "Zed"],
        });
        expect(
            triage(
                "al",
                names,
                (name) => name,
                (a, b) => b.length - a.length,
            ),
        ).toEqual({
            matches: ["al", "Al-Tariq", "alfred", "Alice", "Bob Al"],
            rest: ["Cal", "Zed"],
        });
        expect(sorter("al", names, (name) => name)).toEqual([
            "al",
            "alfred",
            "Alice",
            "Al-Tariq",
            "Bob Al",
            "Cal",
            "Zed",
        ]);
    });
});

it("compares strings by locale", () => {
    expect(strcmp("a", "B")).toBeLessThan(0);
    expect(strcmp("b", "b")).toBe(0);
});
