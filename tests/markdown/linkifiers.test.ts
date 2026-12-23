import {expect, it} from "vitest";

import {linkifier_regex} from "../../src/markdown/linkifier_regex.ts";
import {get_topic_links} from "../../src/markdown/linkifiers.ts";
import type {Linkifier} from "../../src/state/types.ts";

// As the ones of zulip/zulip's web/tests/markdown.test.cjs
// (Apache-2.0).
const linkifiers: Linkifier[] = [
    {
        id: 1,
        pattern: "#(?P<id>[0-9]{2,8})",
        url_template: "https://trac.example.com/ticket/{id}",
    },
    {
        id: 2,
        pattern: "ZBUG_(?P<id>[0-9]{2,8})",
        url_template: "https://trac2.zulip.net/ticket/{id}",
    },
    // Not readable without re2.
    {id: 4, pattern: "(?i)abc", url_template: "https://example.com"},
];

it("finds the links of a topic", () => {
    const ticket = (id: number): {url: string; text: string} => ({
        url: `https://trac.example.com/ticket/${id}`,
        text: `#${id}`,
    });
    const zulip_link = {url: "https://google.com", text: "https://google.com"};
    expect(get_topic_links("", linkifiers)).toEqual([]);
    expect(get_topic_links("No links here", linkifiers)).toEqual([]);
    expect(get_topic_links("Two #123 #456 here", linkifiers)).toEqual([ticket(123), ticket(456)]);
    expect(get_topic_links("ZBUG_123 with https://google.com, #45", linkifiers)).toEqual([
        {url: "https://trac2.zulip.net/ticket/123", text: "ZBUG_123"},
        zulip_link,
        ticket(45),
    ]);
});

it("links overlapping matches once, by the first linkifier", () => {
    const zoned: Linkifier[] = [
        {id: 1, pattern: "issue [0-9]+", url_template: "https://example.com/first"},
        {id: 2, pattern: "[0-9]+ again", url_template: "https://example.com/second"},
        {id: 3, pattern: "https://a.b/", url_template: "https://example.com/third"},
    ];
    expect(get_topic_links("issue 12 again, https://a.b/", zoned)).toEqual([
        {url: "https://example.com/first", text: "issue 12"},
        {url: "https://example.com/third", text: "https://a.b/"},
    ]);
});

it("reads the escapes of re2", () => {
    const check = (pattern: string, text: string): string | undefined =>
        linkifier_regex(pattern)?.exec(text)?.[0];
    expect(check(String.raw`\_\#\-[\-\w]+\pL`, "x _#--a-é")).toBe("_#--a-é");
    expect(check(String.raw`\\\d\x{00e9}\.`, String.raw`\5é.`)).toBe(String.raw`\5é.`);
    // Only without Unicode mode, which this syntax rules out.
    expect(check(String.raw`a}\_`, "a}_")).toBe("a}_");
    expect(linkifier_regex(String.raw`a}\pL`)).toBeUndefined();
    expect(linkifier_regex("a(?i)bc")).toBeUndefined();
});

it("reads the flags that a pattern starts with", () => {
    const linkifiers = [
        {id: 1, pattern: "(?i)bug-(?P<id>[0-9]+)", url_template: "https://example.com/{id}"},
    ];
    expect(get_topic_links("BUG-7 and Bug-8, debug-9", linkifiers)).toEqual([
        {url: "https://example.com/7", text: "BUG-7"},
        {url: "https://example.com/8", text: "Bug-8"},
    ]);
    // Flags that JavaScript lacks.
    expect(
        get_topic_links("foo", [{id: 1, pattern: "(?L)foo", url_template: "https://example.com"}]),
    ).toEqual([]);
});
