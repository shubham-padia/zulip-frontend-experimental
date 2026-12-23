import {beforeAll, expect, it} from "vitest";

import {load_linkifier_engine} from "../../src/markdown/linkifier_regex.ts";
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
    // Not readable by re2.
    {id: 4, pattern: "a(?=b)c", url_template: "https://example.com"},
];

beforeAll(async () => {
    // The server links topics until the engine has loaded.
    expect(get_topic_links("#123", linkifiers)).toEqual([]);
    await load_linkifier_engine();
});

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

it("reads what only re2 understands", () => {
    const text_of_link = (pattern: string, topic: string): string | undefined =>
        get_topic_links(topic, [{id: 1, pattern, url_template: "https://example.com"}])[0]?.text;
    expect(text_of_link(String.raw`\_\#\-[\-\w]+\pL`, "x _#--a-é")).toBe("_#--a-é");
    expect(text_of_link(String.raw`\\\d\x{00e9}\.`, String.raw`\5é.`)).toBe(String.raw`\5é.`);
    expect(text_of_link(String.raw`a}\pL`, "a}é")).toBe("a}é");
    expect(text_of_link("a(?i)bc", "aBC")).toBe("aBC");
    expect(text_of_link("(?i)bug-[0-9]+", "debug-9 BUG-7")).toBe("BUG-7");
    // Not re2's syntax.
    expect(text_of_link("(?L)foo", "foo")).toBeUndefined();
});

it("fills in the named groups that matched", () => {
    const pattern = "(?P<repo>[a-z]+)?#(?P<id>[0-9]+)";
    const linkifiers = [{id: 1, pattern, url_template: "https://example.com/{repo}/{id}"}];
    expect(get_topic_links("web#7 #8", linkifiers)).toEqual([
        {url: "https://example.com/web/7", text: "web#7"},
        {url: "https://example.com//8", text: "#8"},
    ]);
});

// The browser's own regular expressions would take years for this.
it("does not freeze on text that nearly matches", () => {
    const linkifiers = [
        {id: 1, pattern: "(?P<id>([a-z]+-?)+[0-9]+)", url_template: "https://example.com/{id}"},
    ];
    expect(get_topic_links("a".repeat(60), linkifiers)).toEqual([]);
});
