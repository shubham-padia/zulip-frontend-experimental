import {describe, expect, it} from "vitest";

import type {NarrowCanonicalTerm, NarrowTermContext} from "../src/narrow_terms.ts";
import {
    canonicalize_operator,
    convert_suggestion_to_term,
    encode_search_operand,
    parse_date_operand,
    parse_search_string,
    same_terms,
    sorted_other_user_ids,
    sorted_term_types,
    term_to_suggestion,
    term_type,
    unparse_search_terms,
} from "../src/narrow_terms.ts";

const channels = new Map([
    [9, "Denmark"],
    [10, "Verona channel"],
]);
const users = new Map([
    [8, {full_name: "King Hamlet", email: "hamlet@zulip.com"}],
    [11, {full_name: "Iago", email: "iago@zulip.com"}],
    [12, {full_name: "Othello, the Moor of Venice", email: "othello@zulip.com"}],
]);

const context: NarrowTermContext = {
    channel_name: (channel_id) => channels.get(channel_id),
    channel_id_by_name: (name) =>
        [...channels].find(([, channel]) => channel.toLowerCase() === name.toLowerCase())?.[0],
    channel_id_by_old_name: () => undefined,
    user_full_name: (user_id) => users.get(user_id)?.full_name,
    user_id_by_email_or_name: (text) =>
        [...users].find(
            ([, user]) =>
                user.email === text.toLowerCase() ||
                user.full_name.toLowerCase() === text.toLowerCase(),
        )?.[0],
    current_user_id: 11,
};

function convert(text: string): (NarrowCanonicalTerm | undefined)[] {
    return parse_search_string(text).map((suggestion) =>
        convert_suggestion_to_term(suggestion, context),
    );
}

describe("canonicalize_operator", () => {
    it("maps legacy and mixed-case names", () => {
        expect(canonicalize_operator("Stream")).toBe("channel");
        expect(canonicalize_operator("streams")).toBe("channels");
        expect(canonicalize_operator("subject")).toBe("topic");
        expect(canonicalize_operator("pm-with")).toBe("dm");
        expect(canonicalize_operator("group-pm-with")).toBe("dm-including");
        expect(canonicalize_operator("from")).toBe("sender");
        expect(canonicalize_operator("has")).toBe("has");
        expect(canonicalize_operator("Date")).toBe("date");
        expect(canonicalize_operator("time")).toBeUndefined();
    });
});

describe("parse_search_string", () => {
    it("splits operators and joins free text, as Filter.parse", () => {
        expect(parse_search_string("channel:Denmark lunch plans -is:starred")).toEqual([
            {operator: "channel", operand: "Denmark", negated: false},
            {operator: "search", operand: "lunch plans", negated: false},
            {operator: "is", operand: "starred", negated: true},
        ]);
    });

    it("reads quoted and encoded operands", () => {
        expect(parse_search_string('topic:"lunch time" sender:a+b@zulip.com')).toEqual([
            {operator: "topic", operand: "lunch time", negated: false},
            {operator: "sender", operand: "a+b@zulip.com", negated: false},
        ]);
        expect(parse_search_string("topic:100%25+done channel:Verona+channel")).toEqual([
            {operator: "topic", operand: "100% done", negated: false},
            {operator: "channel", operand: "Verona channel", negated: false},
        ]);
        expect(parse_search_string("topic:%E0")).toEqual([
            {operator: "topic", operand: "%E0", negated: false},
        ]);
    });

    it("keeps unknown operators and quoted phrases as text", () => {
        expect(parse_search_string('meet at 10:30 "exact phrase"')).toEqual([
            {operator: "search", operand: 'meet at 10:30 "exact phrase"', negated: false},
        ]);
        expect(parse_search_string("")).toEqual([]);
    });
});

// The cases of zulip/zulip's web/tests/filter.test.cjs (Apache-2.0).
describe("Zulip's cases of searches as typed", () => {
    const written = (terms: ReturnType<typeof parse_search_string>): string[] =>
        terms.map(({operator, operand, negated}) => `${negated ? "-" : ""}${operator}=${operand}`);

    it.each([
        ["channel:Foo topic:bar yo", ["channel=Foo", "topic=bar", "search=yo"]],
        ["channel:7th", ["channel=7th"]],
        ["stream:7 topic:Bar yo", ["channel=7", "topic=Bar", "search=yo"]],
        ["dm:leo+test@zulip.com", ["dm=leo+test@zulip.com"]],
        ["sender:leo+test@zulip.com", ["sender=leo+test@zulip.com"]],
        ["https://www.google.com", ["search=https://www.google.com"]],
        ["text channel:7 more text", ["search=text", "channel=7", "search=more text"]],
        ["text channels:public more", ["search=text", "channels=public", "search=more"]],
        ["-channels:public", ["-channels=public"]],
        ["streams:public", ["channels=public"]],
        [
            ":channel: channel:7 :emoji: are cool",
            ["search=:channel:", "channel=7", "search=:emoji: are cool"],
        ],
        ["channel:7 -:emoji: are cool", ["channel=7", "search=-:emoji: are cool"]],
        [
            'channel: 7 topic: "separated with space"',
            ["channel=", "search=7", "topic=", 'search="separated with space"'],
        ],
        ["topic: is:starred", ["topic=", "is=starred"]],
        ["date:a week ago", ["date=a", "search=week ago"]],
        ["date:2025-03-12 hello", ["date=2025-03-12", "search=hello"]],
        ["topic:%09+%22%25%2B.%C2%A0", ['topic=\t "%+.\u{A0}']],
    ])("reads %s", (text, expected) => {
        expect(written(parse_search_string(text))).toEqual(expected);
    });

    it.each([
        "channel:7 -topic:Bar yo",
        "channels:public text",
        "-channels:public",
        "id:50",
        "near:150",
        "topic:%09+%22%25%2B.%C2%A0",
    ])("writes %s as it was read", (text) => {
        expect(unparse_search_terms(parse_search_string(text))).toBe(text);
    });

    it("writes the current names of operators", () => {
        expect(unparse_search_terms(parse_search_string("stream:7 subject:Bar"))).toBe(
            "channel:7 topic:Bar",
        );
    });
});

describe("unparse_search_terms", () => {
    it("round-trips with parse_search_string", () => {
        for (const text of [
            "channel:Denmark topic:lunch+time",
            "-sender:hamlet@zulip.com has:link hello world",
            "topic:100%25+done",
            'topic:a%22b search words "quoted"',
        ]) {
            expect(unparse_search_terms(parse_search_string(text))).toBe(text);
        }
    });

    it("leaves out operands of operator suggestions", () => {
        expect(
            unparse_search_terms([{operator: "sender", operand: "x", negated: true}], true),
        ).toBe("-sender:");
        expect(unparse_search_terms([{operator: "", operand: "", negated: false}])).toBe("");
    });

    it("encodes spaces, quotes, plus and percent", () => {
        expect(encode_search_operand('a b"c+d%')).toBe("a+b%22c%2Bd%25");
    });
});

describe("convert_suggestion_to_term", () => {
    it("resolves channel and user names to ids", () => {
        expect(convert("channel:denmark channel:10 channel:Nowhere channel:99")).toEqual([
            {operator: "channel", operand: 9, negated: false},
            {operator: "channel", operand: 10, negated: false},
            undefined,
            undefined,
        ]);
        expect(
            convert('sender:me sender:hamlet@zulip.com -sender:"King Hamlet" sender:99 sender:'),
        ).toEqual([
            {operator: "sender", operand: 11, negated: false},
            {operator: "sender", operand: 8, negated: false},
            {operator: "sender", operand: 8, negated: true},
            undefined,
            undefined,
        ]);
    });

    it("sorts DM participants without the current user", () => {
        expect(convert("dm:12,me,8 dm:me dm-including:8 dm:8,nobody dm:")).toEqual([
            {operator: "dm", operand: [8, 12], negated: false},
            {operator: "dm", operand: [11], negated: false},
            {operator: "dm-including", operand: [8], negated: false},
            undefined,
            undefined,
        ]);
    });

    it("canonicalizes keyword operands", () => {
        expect(
            convert("mentions:me mentions:8 is:private is:Starred is:bogus has:images has:bogus"),
        ).toEqual([
            {operator: "is", operand: "mentioned", negated: false},
            {operator: "mentions", operand: 8, negated: false},
            {operator: "is", operand: "dm", negated: false},
            {operator: "is", operand: "starred", negated: false},
            undefined,
            {operator: "has", operand: "image", negated: false},
            undefined,
        ]);
        expect(convert("in:home in:bogus channels:public channels:bogus")).toEqual([
            {operator: "in", operand: "home", negated: false},
            undefined,
            {operator: "channels", operand: "public", negated: false},
            undefined,
        ]);
    });

    it("accepts message ids only when not negated", () => {
        expect(convert("id:42 near:7 -with:3 id:x")).toEqual([
            {operator: "id", operand: 42, negated: false},
            {operator: "near", operand: 7, negated: false},
            undefined,
            undefined,
        ]);
    });

    it("accepts a past date, only when not negated", () => {
        expect(convert("date:2024-01-01 -date:2024-01-01")).toEqual([
            {operator: "date", operand: "2024-01-01", negated: false},
            undefined,
        ]);
        expect(convert("DATE:2024-02-29")).toEqual([
            {operator: "date", operand: "2024-02-29", negated: false},
        ]);
        for (const operand of [
            "2024-1-1",
            "2024-01-01abcd",
            "2023-02-29",
            "2024-13-01",
            "1500-01-06",
            "2020-",
            `${new Date().getFullYear() + 1}-01-01`,
            "",
        ]) {
            expect(
                convert_suggestion_to_term({operator: "date", operand, negated: false}, context),
            ).toBeUndefined();
        }
    });

    it("keeps topics and straightens curly quotes in free text", () => {
        expect(convert("topic:")).toEqual([{operator: "topic", operand: "", negated: false}]);
        expect(
            convert_suggestion_to_term(
                {operator: "search", operand: "“exact”", negated: false},
                context,
            ),
        ).toEqual({operator: "search", operand: '"exact"', negated: false});
        expect(
            convert_suggestion_to_term({operator: "", operand: "", negated: false}, context),
        ).toBeUndefined();
    });
});

describe("term types", () => {
    const terms: NarrowCanonicalTerm[] = [
        {operator: "search", operand: "x", negated: false},
        {operator: "is", operand: "starred", negated: false},
        {operator: "channel", operand: 9, negated: true},
        {operator: "topic", operand: "lunch", negated: false},
    ];

    it("names and sorts terms as Filter.sorted_term_types", () => {
        expect(term_type({operator: "has", operand: "link", negated: true})).toBe("not-has-link");
        expect(sorted_term_types(terms)).toEqual(["topic", "is-starred", "search", "not-channel"]);
    });

    it("compares terms by value", () => {
        expect(
            same_terms(
                terms,
                terms.map((term) => ({...term})),
            ),
        ).toBe(true);
        expect(same_terms(terms, terms.slice(1))).toBe(false);
        expect(
            same_terms(
                [{operator: "dm", operand: [8, 12], negated: false}],
                [{operator: "dm", operand: [8], negated: false}],
            ),
        ).toBe(false);
        expect(term_to_suggestion({operator: "dm", operand: [8, 12], negated: false})).toEqual({
            operator: "dm",
            operand: "8,12",
            negated: false,
        });
    });
});

describe("parse_date_operand", () => {
    it("returns the local midnight of the day", () => {
        expect(parse_date_operand("2024-03-10")).toEqual(new Date(2024, 2, 10));
        expect(parse_date_operand("1970-01-01")).toEqual(new Date(1970, 0, 1));
        expect(parse_date_operand("1969-12-31")).toBeUndefined();
    });
});

describe("sorted_other_user_ids", () => {
    it("drops the current user unless they are the only participant", () => {
        expect(sorted_other_user_ids([12, 11, 8], 11)).toEqual([8, 12]);
        expect(sorted_other_user_ids([11], 11)).toEqual([11]);
    });

    it("counts each participant once", () => {
        expect(sorted_other_user_ids([12, 8, 12], 11)).toEqual([8, 12]);
    });
});
