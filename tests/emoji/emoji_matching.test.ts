import {describe, expect, it} from "vitest";

import {build_emoji_data} from "../../src/emoji/emoji_data.ts";
import type {EmojiSuggestion} from "../../src/emoji/emoji_matching.ts";
import {
    get_emoji_collection,
    get_emoji_matcher,
    popular_emojis,
    search_emojis,
    sort_emojis,
} from "../../src/emoji/emoji_matching.ts";
import {make_realm_emoji, server_emoji_data} from "../fixtures/emoji_data.ts";

const data = build_emoji_data(server_emoji_data, {
    "1": make_realm_emoji({id: "1", name: "green_tick"}),
    "2": make_realm_emoji({id: "2", name: "heart"}),
    "3": make_realm_emoji({id: "3", name: "party_parrot"}),
});
const collection = get_emoji_collection(data);

function names(suggestions: EmojiSuggestion[]): string[] {
    return suggestions.map((suggestion) => suggestion.emoji_name);
}

function typeahead(query: string): string[] {
    const matcher = get_emoji_matcher(query);
    return names(
        sort_emojis(
            collection.filter((item) => matcher(item)),
            query,
            popular_emojis,
        ),
    );
}

describe("get_emoji_collection", () => {
    it("lists every emoji under each of its names", () => {
        expect(names(collection).slice(0, 3)).toEqual(["grinning", "happy", "smile"]);
        expect(names(collection).slice(-4)).toEqual([
            "green_tick",
            "heart",
            "party_parrot",
            "zulip",
        ]);
        expect(names(collection)).toContain("thumbs_up");
    });
});

describe("compose emoji typeahead", () => {
    it("puts exact matches first, then popular emoji", () => {
        expect(typeahead("tada")).toEqual(["tada"]);
        expect(typeahead("th")).toEqual(["thumbs_up"]);
        expect(typeahead("+")).toEqual(["+1"]);
    });

    it("favors custom emoji and hides Unicode emoji they replace", () => {
        expect(typeahead("par")).toEqual(["party_parrot", "partying_face"]);
        expect(typeahead("heart")).toEqual(["heart"]);
        expect(typeahead("love")).toEqual([]);
    });

    it("matches spaces as underscores and the emoji character itself", () => {
        expect(typeahead("slight smile")).toEqual(["slight_smile"]);
        expect(typeahead("🐙")).toEqual(["octopus"]);
    });

    it("lists each emoji once, under its best name", () => {
        expect(typeahead("o")).toEqual(["octopus", "working_on_it", "party_parrot", "hooray"]);
    });
});

describe("search_emojis", () => {
    it("matches every word of the query in one name", () => {
        expect(names(search_emojis(data, " Hammer Wre ", []))).toEqual(["hammer_and_wrench"]);
        expect(names(search_emojis(data, "x y", []))).toEqual([]);
    });

    it("finds emoji by their character", () => {
        expect(names(search_emojis(data, "🎸⭐", []))).toEqual(["star", "guitar"]);
    });
});
