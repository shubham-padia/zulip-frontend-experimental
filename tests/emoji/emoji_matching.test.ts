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

// The cases of zulip/zulip's web/tests/typeahead.test.cjs (Apache-2.0).
describe("Zulip's emoji matching cases", () => {
    // Custom emoji have no code.
    const suggestion = (emoji_name: string, emoji_code?: string): EmojiSuggestion => ({
        emoji_name,
        emoji:
            emoji_code === undefined
                ? {
                      name: emoji_name,
                      aliases: [emoji_name],
                      is_realm_emoji: true,
                      emoji_code: emoji_name,
                      reaction_type: "realm_emoji",
                      url: "/custom.png",
                      still_url: null,
                  }
                : {name: emoji_name, aliases: [emoji_name], is_realm_emoji: false, emoji_code},
    });
    const emojis = [
        suggestion("japanese_post_office"),
        suggestion("tada"),
        suggestion("panda_face", "1f43c"),
        suggestion("slight_smile", "1f642"),
        suggestion("smile", "1f604"),
        suggestion("ice_cream", "1f368"),
        suggestion("soft_ice_cream", "1f366"),
        suggestion("horizontal_traffic_light", "1f6a5"),
        suggestion("traffic_light", "1f6a6"),
        suggestion("large_blue_diamond", "1f537"),
        suggestion("small_blue_diamond", "1f539"),
    ];
    const matches = (query: string): string[] => {
        const matcher = get_emoji_matcher(query);
        return names(emojis.filter((emoji) => matcher(emoji))).toSorted();
    };

    it.each([
        ["notaemoji", []],
        ["da_", []],
        ["da", ["panda_face", "tada"]],
        ["smil", ["slight_smile", "smile"]],
        ["mile", ["slight_smile", "smile"]],
        ["japanese_post_", ["japanese_post_office"]],
        ["ice_cream", ["ice_cream", "soft_ice_cream"]],
        ["blue_dia", ["large_blue_diamond", "small_blue_diamond"]],
        ["traffic_", ["horizontal_traffic_light", "traffic_light"]],
        ["🐼", ["panda_face"]],
    ])("finds the emoji for %s, with spaces for underscores too", (query, expected) => {
        expect(matches(query)).toEqual(expected);
        expect(matches(query.replaceAll("_", " "))).toEqual(expected);
    });

    it("matches an emoji whose code is no character by its name", () => {
        const invalid = suggestion("invalid_emoji", "110000");
        expect(get_emoji_matcher("🐼")(invalid)).toBe(false);
        expect(get_emoji_matcher("invalid")(invalid)).toBe(true);
    });

    const smiles = [
        suggestion("smile"),
        suggestion("slight_smile", "1f642"),
        suggestion("small_airplane"),
    ];
    const traffic_lights = [suggestion("horizontal_traffic_light"), suggestion("traffic_light")];
    const thanks = [suggestion("thank_you", "1f64f"), suggestion("thank_you_custom")];

    it.each([
        {
            why: "popular emoji first, then names that start with it",
            query: "th",
            emojis: [
                suggestion("mother_nature"),
                suggestion("thermometer"),
                suggestion("thumbs_down"),
                suggestion("thumbs_up", "1f44d"),
            ],
            expected: ["thumbs_up", "thermometer", "thumbs_down", "mother_nature"],
        },
        {
            why: "a popular emoji by a later word",
            query: "sm",
            emojis: smiles,
            expected: ["slight_smile", "smile", "small_airplane"],
        },
        {
            why: "the same in upper case",
            query: "SM",
            emojis: smiles,
            expected: ["slight_smile", "smile", "small_airplane"],
        },
        {
            why: "the start of a name before its middle",
            query: "traffic_li",
            emojis: traffic_lights,
            expected: ["traffic_light", "horizontal_traffic_light"],
        },
        {
            why: "the same with a space",
            query: "traffic li",
            emojis: traffic_lights,
            expected: ["traffic_light", "horizontal_traffic_light"],
        },
        {
            why: "one name for each emoji",
            query: "tear",
            emojis: [
                suggestion("laughter_tears", "1f602"),
                suggestion("tear", "1f972"),
                suggestion("smile_with_tear", "1f972"),
            ],
            expected: ["tear", "laughter_tears"],
        },
        {
            why: "custom emoji before Unicode ones",
            query: "thank",
            emojis: thanks,
            expected: ["thank_you_custom", "thank_you"],
        },
        {
            why: "an exact match before custom emoji",
            query: "thank you",
            emojis: thanks,
            expected: ["thank_you", "thank_you_custom"],
        },
    ])("sorts $why for $query", ({query, emojis: unsorted, expected}) => {
        expect(names(sort_emojis(unsorted, query, popular_emojis))).toEqual(expected);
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
