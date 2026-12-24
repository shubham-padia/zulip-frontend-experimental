import {describe, expect, it} from "vitest";

import {
    by_channel_topic_list_url,
    decode_hash_component,
    encode_hash_component,
    narrow_near_hash,
    narrow_permalink_hash,
    narrow_to_hash,
    parse_channel_topic_list_hash,
    parse_narrow_hash,
    parse_narrow_location,
    parse_narrow_terms,
} from "../src/narrow_url.ts";
import type {NarrowUrlContext} from "../src/narrow_url.ts";

import narrow_url_test_cases from "./fixtures/narrow_url_to_narrow_terms.json";
import url_encoding_test_cases from "./fixtures/url_encoding_test_cases.json";

const channels = new Map([
    [9, "Denmark"],
    [10, "Verona channel"],
    [11, "日本語のチャンネル名前がとても長い"],
]);
const users = new Map([
    [8, "King Hamlet"],
    [11, "Iago"],
    [12, "Othello, the Moor of Venice"],
]);

const context: NarrowUrlContext = {
    channel_name: (channel_id) => channels.get(channel_id),
    channel_id_by_name: (name) => [...channels].find(([, channel]) => channel === name)?.[0],
    channel_id_by_old_name: () => undefined,
    user_full_name: (user_id) => users.get(user_id),
    current_user_id: 11,
};

describe("hash components", () => {
    it.each(url_encoding_test_cases)("encodes $name as the server does", (test_case) => {
        expect(encode_hash_component(test_case.input)).toBe(test_case.expected_output);
        expect(decode_hash_component(test_case.expected_output)).toBe(test_case.input);
    });

    it("round-trips text with characters browsers rewrite", () => {
        for (const text of ["topic.with.dots", "100% (done)!", "it's *bold*", "café"]) {
            expect(decode_hash_component(encode_hash_component(text))).toBe(text);
        }
        expect(encode_hash_component("a.b c")).toBe("a.2Eb.20c");
    });
});

describe("narrow_near_hash", () => {
    it("opens a narrow at a message, as the web app's near links", () => {
        expect(narrow_near_hash({kind: "combined_feed"}, 30, context)).toBe("#narrow/near/30");
        expect(narrow_near_hash({kind: "channel", channel_id: 9}, 30, context)).toBe(
            "#narrow/channel/9-Denmark/near/30",
        );
        expect(
            parse_narrow_location(narrow_near_hash({kind: "starred"}, 30, context), context),
        ).toEqual({narrow: {kind: "starred"}, anchor_message_id: 30});
        expect(
            parse_narrow_location(narrow_near_hash({kind: "combined_feed"}, 30, context), context),
        ).toEqual({narrow: {kind: "combined_feed"}, anchor_message_id: 30});
    });
});

describe("narrow_to_hash", () => {
    it("builds the same URLs as the Zulip web app", () => {
        expect(narrow_to_hash({kind: "combined_feed"}, context)).toBe("#feed");
        expect(narrow_to_hash({kind: "channel", channel_id: 10}, context)).toBe(
            "#narrow/channel/10-Verona-channel",
        );
        expect(narrow_to_hash({kind: "topic", channel_id: 9, topic: "lunch.time"}, context)).toBe(
            "#narrow/channel/9-Denmark/topic/lunch.2Etime",
        );
        expect(narrow_to_hash({kind: "dm", user_ids: [8]}, context)).toBe(
            "#narrow/dm/8-King-Hamlet",
        );
        expect(narrow_to_hash({kind: "dm", user_ids: [8, 12]}, context)).toBe(
            "#narrow/dm/8,12-group",
        );
        expect(narrow_to_hash({kind: "dm", user_ids: [99]}, context)).toBe("#narrow/dm/99");
        expect(narrow_to_hash({kind: "mentions"}, context)).toBe("#narrow/is/mentioned");
        expect(narrow_to_hash({kind: "starred"}, context)).toBe("#narrow/is/starred");
        expect(narrow_to_hash({kind: "my_reactions"}, context)).toBe(
            "#narrow/has/reaction/sender/me",
        );
    });

    it("drops a channel name that encoding would make too long", () => {
        expect(narrow_to_hash({kind: "channel", channel_id: 11}, context)).toBe(
            "#narrow/channel/11",
        );
        expect(narrow_to_hash({kind: "channel", channel_id: 404}, context)).toBe(
            "#narrow/channel/404-unknown",
        );
    });
});

it.each([
    ["test stream autocomplete", true],
    ["books, film, tv, and games", true],
    // Chinese, and accented letters, take many characters each.
    ["精选 - 译文", false],
    ["goûta à l'œuf brûlé", false],
    // Short names, where a few characters are much of the URL.
    ["యశ", false],
    ["(2+3)%5", false],
    ["abcd é", false],
    // At the limits: ten more characters, and half as long again.
    ["abcdefghijklmnop éé", true],
    ["abcdefghijklmno éé", true],
    ["abcdefghijklmnopqrstu éé.", false],
])("names the channel in its URL only while that stays short: %s", (name, is_named) => {
    const hash = narrow_to_hash(
        {kind: "channel", channel_id: 1},
        {...context, channel_name: () => name},
    );
    const slug = `1-${name.replaceAll(" ", "-")}`;
    expect(hash).toBe(`#narrow/channel/${is_named ? encode_hash_component(slug) : 1}`);
});

describe("parse_narrow_hash", () => {
    it("parses the combined feed and its old names", () => {
        for (const hash of ["", "#", "#feed", "#all_messages", "#narrow", "#narrow/"]) {
            expect(parse_narrow_hash(hash, context)).toEqual({kind: "combined_feed"});
        }
    });

    it("parses channel and topic narrows, including old forms", () => {
        expect(parse_narrow_hash("#narrow/channel/9-Denmark", context)).toEqual({
            kind: "channel",
            channel_id: 9,
        });
        expect(parse_narrow_hash("#narrow/stream/Denmark/subject/lunch.2Etime", context)).toEqual({
            kind: "topic",
            channel_id: 9,
            topic: "lunch.time",
        });
        expect(parse_narrow_hash("#narrow/channel/9-Denmark/topic/", context)).toEqual({
            kind: "topic",
            channel_id: 9,
            topic: "",
        });
        expect(parse_narrow_hash("#narrow/channel/9-Denmark/topic/x/near/42", context)).toEqual({
            kind: "topic",
            channel_id: 9,
            topic: "x",
        });
    });

    it("stops at an empty operator, as the web app does", () => {
        expect(parse_narrow_hash("#narrow/channel/9-Denmark/topic/lunch/", context)).toEqual({
            kind: "topic",
            channel_id: 9,
            topic: "lunch",
        });
        expect(parse_narrow_hash("#narrow/channel/9-Denmark/", context)).toEqual({
            kind: "channel",
            channel_id: 9,
        });
        expect(parse_narrow_hash("#narrow/dm/8-King-Hamlet//topic/x", context)).toEqual({
            kind: "dm",
            user_ids: [8],
        });
    });

    it("keeps the id of a channel the user cannot see", () => {
        expect(parse_narrow_hash("#narrow/channel/404-secret", context)).toEqual({
            kind: "channel",
            channel_id: 404,
        });
        expect(parse_narrow_hash("#narrow/channel/no-such-name", context)).toEqual({
            kind: "channel",
            channel_id: -1,
        });
    });

    it("parses DM narrows", () => {
        expect(parse_narrow_hash("#narrow/dm/8-King-Hamlet", context)).toEqual({
            kind: "dm",
            user_ids: [8],
        });
        expect(parse_narrow_hash("#narrow/pm-with/12,8,11-group", context)).toEqual({
            kind: "dm",
            user_ids: [8, 12],
        });
        expect(parse_narrow_hash("#narrow/dm/me", context)).toEqual({kind: "dm", user_ids: [11]});
        // A name after the ids may have commas.
        expect(parse_narrow_hash("#narrow/dm/8-Hamlet,-King", context)).toEqual({
            kind: "dm",
            user_ids: [8],
        });
        expect(parse_narrow_hash("#narrow/dm/11,11", context)).toEqual({
            kind: "dm",
            user_ids: [11],
        });
    });

    it("lists each user once", () => {
        expect(parse_narrow_hash("#narrow/dm/12,8,12-group", context)).toEqual({
            kind: "dm",
            user_ids: [8, 12],
        });
        expect(parse_narrow_terms("#narrow/sender/8,8", context)).toEqual([
            {operator: "sender", operand: 8, negated: false},
        ]);
    });

    it("keeps a user it cannot identify as an unknown one", () => {
        for (const slug of ["abc", "8x", "99999999999999999999"]) {
            expect(parse_narrow_hash(`#narrow/dm/${slug}`, context)).toEqual({
                kind: "dm",
                user_ids: [-1],
            });
        }
        // An address, a list with one that is no id, and an empty one.
        for (const slug of ["8@example.com", "8,invalid", ",8", "8,99999999999999999"]) {
            expect(parse_narrow_hash(`#narrow/dm/${slug}`, context)).toEqual({
                kind: "dm",
                user_ids: slug === "8@example.com" ? [-1] : [-1, 8],
            });
        }
        for (const slug of ["user8", "8,12", "11,invalid"]) {
            expect(parse_narrow_terms(`#narrow/sender/${slug}`, context)).toEqual([
                {operator: "sender", operand: -1, negated: false},
            ]);
        }
    });

    it("parses the mentions, starred and reactions views", () => {
        expect(parse_narrow_hash("#narrow/is/mentioned", context)).toEqual({kind: "mentions"});
        expect(parse_narrow_hash("#narrow/mentions/me", context)).toEqual({kind: "mentions"});
        expect(parse_narrow_hash("#narrow/is/starred", context)).toEqual({kind: "starred"});
        for (const hash of [
            "#narrow/has/reaction/sender/me",
            "#narrow/sender/11-Iago/has/reaction",
        ]) {
            expect(parse_narrow_hash(hash, context)).toEqual({kind: "my_reactions"});
        }
    });

    it("rejects hashes that are not narrows or are malformed", () => {
        for (const hash of [
            "#inbox",
            "#settings/profile",
            "#narrow/channel",
            "#narrow/channel/.E0",
            "#narrow/bogus/x",
            "#narrow/is/bogus",
            "#narrow/sender/",
        ]) {
            expect(parse_narrow_hash(hash, context)).toBeUndefined();
        }
    });

    it("parses other combinations of terms as filters", () => {
        expect(parse_narrow_hash("#narrow/is/unread", context)).toEqual({
            kind: "filter",
            terms: [{operator: "is", operand: "unread", negated: false}],
        });
        expect(parse_narrow_hash("#narrow/is/starred/is/mentioned", context)).toEqual({
            kind: "filter",
            terms: [
                {operator: "is", operand: "starred", negated: false},
                {operator: "is", operand: "mentioned", negated: false},
            ],
        });
        expect(parse_narrow_hash("#narrow/has/reaction/sender/8", context)).toEqual({
            kind: "filter",
            terms: [
                {operator: "has", operand: "reaction", negated: false},
                {operator: "sender", operand: 8, negated: false},
            ],
        });
        expect(parse_narrow_hash("#narrow/channel/9/channel/10", context)).toEqual({
            kind: "filter",
            terms: [
                {operator: "channel", operand: 9, negated: false},
                {operator: "channel", operand: 10, negated: false},
            ],
        });
        expect(parse_narrow_hash("#narrow/topic/lunch", context)).toEqual({
            kind: "filter",
            terms: [{operator: "topic", operand: "lunch", negated: false}],
        });
        expect(parse_narrow_hash("#narrow/channel/9-Denmark/dm/8", context)).toEqual({
            kind: "filter",
            terms: [
                {operator: "channel", operand: 9, negated: false},
                {operator: "dm", operand: [8], negated: false},
            ],
        });
        expect(
            parse_narrow_hash("#narrow/stream/Denmark/-topic/x/search/two.20words", context),
        ).toEqual({
            kind: "filter",
            terms: [
                {operator: "channel", operand: 9, negated: false},
                {operator: "topic", operand: "x", negated: true},
                {operator: "search", operand: "two words", negated: false},
            ],
        });
        expect(parse_narrow_hash("#narrow/sender/me/mentions/me/has/images", context)).toEqual({
            kind: "filter",
            terms: [
                {operator: "sender", operand: 11, negated: false},
                {operator: "is", operand: "mentioned", negated: false},
                {operator: "has", operand: "image", negated: false},
            ],
        });
    });

    it("leaves near and with out of the view", () => {
        expect(parse_narrow_hash("#narrow/channel/9-Denmark/topic/lunch/near/42", context)).toEqual(
            {kind: "topic", channel_id: 9, topic: "lunch"},
        );
        expect(parse_narrow_hash("#narrow/near/42", context)).toEqual({kind: "combined_feed"});
        expect(parse_narrow_hash("#narrow/in/home", context)).toEqual({kind: "combined_feed"});
        expect(parse_narrow_hash("#narrow/-is/muted", context)).toEqual({kind: "combined_feed"});
        expect(parse_narrow_hash("#narrow/in/all", context)).toEqual({
            kind: "filter",
            terms: [{operator: "in", operand: "all", negated: false}],
        });
    });

    it("writes lasting links with a message that the server has", () => {
        const narrow = {kind: "topic", channel_id: 9, topic: "lunch"} as const;
        const plain = "#narrow/channel/9-Denmark/topic/lunch";
        expect(narrow_permalink_hash(narrow, 42, context)).toBe(`${plain}/with/42`);
        expect(narrow_permalink_hash(narrow, 42.01, context)).toBe(plain);
        expect(narrow_permalink_hash(narrow, undefined, context)).toBe(plain);
        const general_chat = {...narrow, topic: ""};
        expect(
            parse_narrow_location(narrow_permalink_hash(general_chat, 42, context), context),
        ).toEqual({narrow: general_chat, with_message_id: 42});
    });

    it("tells which message near and with links name", () => {
        expect(
            parse_narrow_location("#narrow/channel/9-Denmark/topic/lunch/near/42", context),
        ).toEqual({narrow: {kind: "topic", channel_id: 9, topic: "lunch"}, anchor_message_id: 42});
        expect(parse_narrow_location("#narrow/dm/8-King-Hamlet/with/7", context)).toEqual({
            narrow: {kind: "dm", user_ids: [8]},
            with_message_id: 7,
        });
        expect(parse_narrow_location("#narrow/search/lunch/near/5", context)).toEqual({
            narrow: {
                kind: "filter",
                terms: [{operator: "search", operand: "lunch", negated: false}],
            },
            anchor_message_id: 5,
        });
        expect(parse_narrow_location("#narrow/channel/9-Denmark", context)).toEqual({
            narrow: {kind: "channel", channel_id: 9},
        });
        expect(parse_narrow_location("#feed", context)).toEqual({
            narrow: {kind: "combined_feed"},
        });
        expect(parse_narrow_location("#narrow/near/x", context)).toBeUndefined();
    });

    it("keeps a date in the view, as a filter", () => {
        expect(parse_narrow_location("#narrow/channel/9-Denmark/date/2024-01-01", context)).toEqual(
            {
                narrow: {
                    kind: "filter",
                    terms: [
                        {operator: "channel", operand: 9, negated: false},
                        {operator: "date", operand: "2024-01-01", negated: false},
                    ],
                },
            },
        );
        expect(parse_narrow_hash("#narrow/date/2024-1-1", context)).toBeUndefined();
        expect(parse_narrow_hash("#narrow/-date/2024-01-01", context)).toBeUndefined();
    });

    it("round-trips filter narrows", () => {
        for (const hash of [
            "#narrow/is/unread",
            "#narrow/channel/9-Denmark/search/lunch.20plans",
            "#narrow/-channel/9-Denmark/topic/lunch",
            "#narrow/sender/8-King-Hamlet/has/link",
            "#narrow/dm-including/8,12-group/is/unread",
            "#narrow/id/42",
            "#narrow/channels/public/search/x",
            "#narrow/channel/9-Denmark/date/2024-01-01",
        ]) {
            const narrow = parse_narrow_hash(hash, context);
            expect(narrow?.kind).toBe("filter");
            expect(narrow && narrow_to_hash(narrow, context)).toBe(hash);
        }
    });

    it("rethrows errors other than malformed escapes", () => {
        const broken: NarrowUrlContext = {
            ...context,
            channel_name() {
                throw new Error("broken lookup");
            },
        };
        expect(() => parse_narrow_hash("#narrow/channel/9", broken)).toThrow("broken lookup");
    });
});

type NarrowUrlTestCase = {
    name: string;
    near_link: string;
    channels?: Partial<Record<string, number>>;
    expected_output: {operator: string; operand: unknown; negated: boolean}[] | null;
};

describe("the cases that Zulip's server and web app share", () => {
    const prefix = "http://testserver/";
    const cases: NarrowUrlTestCase[] = narrow_url_test_cases;

    // The other cases are about finding the hash in a URL.
    it.each(cases.filter((test_case) => test_case.near_link.startsWith(`${prefix}#narrow/`)))(
        "parses $name",
        ({near_link, channels: ids_by_name = {}, expected_output}) => {
            const entries = Object.entries(ids_by_name).map(
                ([name, id]) => [name.toLowerCase(), id!] as const,
            );
            const me = 1000;
            const terms = parse_narrow_terms(near_link.slice(prefix.length), {
                ...context,
                channel_name: (channel_id) => entries.find(([, id]) => id === channel_id)?.[0],
                channel_id_by_name: (name) => new Map(entries).get(name.toLowerCase()),
                current_user_id: me,
            });
            if (expected_output === null) {
                // The server refuses a channel that cannot be found,
                // which this client opens to say so.
                const is_possible_id = (id: number): boolean => id > 0 && Number.isSafeInteger(id);
                expect(
                    (terms ?? []).filter(
                        (term) => term.operator !== "channel" || is_possible_id(term.operand),
                    ),
                ).toEqual([]);
                return;
            }
            // The server leaves "me" to its caller.
            const resolved = expected_output.map((term) => {
                if (term.operand !== "me") {
                    return term;
                }
                if (term.operator === "mentions") {
                    return {...term, operator: "is", operand: "mentioned"};
                }
                return {...term, operand: term.operator === "sender" ? me : [me]};
            });
            expect(terms).toEqual(resolved);
        },
    );
});

describe("channel topic list hashes", () => {
    it("builds the same URLs as the Zulip web app", () => {
        expect(by_channel_topic_list_url(10, context)).toBe("#topics/channel/10-Verona-channel");
        expect(by_channel_topic_list_url(404, context)).toBe("#topics/channel/404-unknown");
    });

    it("parses channel ids, names and old operators", () => {
        for (const hash of [
            "#topics/channel/10-Verona-channel",
            "#topics/channel/10",
            "#topics/stream/10/",
            "topics/channel/Verona.20channel",
        ]) {
            expect(parse_channel_topic_list_hash(hash, context)).toEqual({channel_id: 10});
        }
    });

    it("gives no channel for one that cannot be found", () => {
        expect(parse_channel_topic_list_hash("#topics/channel/404-secret", context)).toEqual({
            channel_id: undefined,
        });
        expect(parse_channel_topic_list_hash("#topics/channel/no-such-name", context)).toEqual({
            channel_id: undefined,
        });
    });

    it("rejects other hashes", () => {
        for (const hash of [
            "#topics",
            "#topics/channel",
            "#topics/topic/lunch",
            "#topics/channel/10/topic/lunch",
            "#narrow/channel/10",
            "#topics/channel/.E0",
        ]) {
            expect(parse_channel_topic_list_hash(hash, context)).toBeUndefined();
        }
    });

    it("rethrows errors other than malformed escapes", () => {
        const broken: NarrowUrlContext = {
            ...context,
            channel_name() {
                throw new Error("broken lookup");
            },
        };
        expect(() => parse_channel_topic_list_hash("#topics/channel/9", broken)).toThrow(
            "broken lookup",
        );
    });
});

it("has no terms for a narrow that ends at once", () => {
    expect(parse_narrow_terms("#narrow/", context)).toBeUndefined();
    expect(parse_narrow_terms("#narrow", context)).toBeUndefined();
});
