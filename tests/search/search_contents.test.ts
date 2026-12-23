import {describe, expect, it} from "vitest";

import type {NarrowCanonicalTerm, SearchTermSuggestion} from "../../src/narrow_terms.ts";
import {convert_suggestion_to_term, parse_search_string} from "../../src/narrow_terms.ts";
import {contents_from_suggestions} from "../../src/search/search_contents.ts";
import {search_term_context as context} from "../fixtures/search_terms.ts";

function contents(text: string): ReturnType<typeof contents_from_suggestions> {
    return contents_from_suggestions(parse_search_string(text), (suggestion) =>
        convert_suggestion_to_term(suggestion, context),
    );
}

describe("contents_from_suggestions", () => {
    it("makes pills of valid terms and keeps free text as text", () => {
        expect(contents("channel:Denmark lunch is:starred")).toEqual({
            pills: [
                {operator: "channel", operand: 9, negated: false},
                {operator: "is", operand: "starred", negated: false},
            ],
            text: "lunch",
            has_invalid: false,
        });
    });

    it("keeps invalid terms and an operator to fill in as text", () => {
        expect(contents("is:bogus channel:Denmark sender:")).toEqual({
            pills: [{operator: "channel", operand: 9, negated: false}],
            text: "is:bogus sender:",
            has_invalid: true,
        });
    });

    it("makes a pill of the general chat topic, unless topic: is to fill in", () => {
        const suggestions = parse_search_string("channel:Denmark topic:");
        const to_term = (suggestion: SearchTermSuggestion): NarrowCanonicalTerm | undefined =>
            convert_suggestion_to_term(suggestion, context);
        expect(contents_from_suggestions(suggestions, to_term)).toMatchObject({
            pills: [{operator: "channel"}, {operator: "topic", operand: ""}],
            text: "",
        });
        expect(contents_from_suggestions(suggestions, to_term, true)).toMatchObject({
            pills: [{operator: "channel"}],
            text: "topic:",
        });
    });

    it("drops duplicate pills", () => {
        expect(contents("is:starred is:starred").pills).toHaveLength(1);
    });
});
