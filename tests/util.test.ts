// @vitest-environment jsdom

import {afterEach, expect, it, vi} from "vitest";

import {
    clamp,
    escape_html,
    escape_regexp,
    lower_same,
    name_key,
    parse_json,
    robust_url_decode,
    same_ids,
    sha256_hash,
    strcmp,
} from "../src/util.ts";

afterEach(() => {
    vi.unstubAllGlobals();
});

it("compares texts without case", () => {
    expect(lower_same("abc", "AbC")).toBe(true);
    expect(lower_same("abc", "abcd")).toBe(false);
});

it("compares strings by locale", () => {
    expect(strcmp("a", "B")).toBeLessThan(0);
    expect(strcmp("b", "b")).toBe(0);
});

it("compares lists of ids in order", () => {
    expect(same_ids([], [])).toBe(true);
    expect(same_ids([1, 2], [1, 2])).toBe(true);
    expect(same_ids([1, 2], [2, 1])).toBe(false);
    expect(same_ids([1], [1, 2])).toBe(false);
});

it("decodes what it can of malformed URL-encoded text", () => {
    expect(robust_url_decode("caf%C3%A9%20menu.pdf")).toBe("café menu.pdf");
    expect(robust_url_decode("100%")).toBe("100%");
    expect(robust_url_decode("my%20notes%zz.txt")).toBe("my notes%zz.txt");
});

it("keeps a number within a range", () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-5, 0, 10)).toBe(0);
    expect(clamp(15, 0, 10)).toBe(10);
});

it("escapes text for HTML", () => {
    expect(escape_html(`<a href="x">Tom & Jerry's</a>`)).toBe(
        "&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&#39;s&lt;/a&gt;",
    );
});

it("hashes text where the browser can", async () => {
    vi.stubGlobal("isSecureContext", true);
    expect(await sha256_hash("Hello ✔")).toBe(
        "98461549be52e4aba9f0054c5f24c3649605650a5a3f763eddc6de3fd9fa5791",
    );
    vi.stubGlobal("isSecureContext", false);
    expect(await sha256_hash("Hello ✔")).toBeUndefined();
});

it("parses JSON, or gives undefined", () => {
    expect(parse_json('{"a": 1}')).toEqual({a: 1});
    expect(parse_json("{")).toBeUndefined();
});

it("escapes text for a regular expression", () => {
    const text = "a.b*(c) [d]? {1} $x^|\\";
    expect(new RegExp(`^${escape_regexp(text)}$`, "u").test(text)).toBe(true);
    expect(new RegExp(escape_regexp("a.b"), "u").test("axb")).toBe(false);
});

it("makes keys of names that are not what every object has", () => {
    expect(name_key("Lunch")).toBe("lunch");
    const record: Record<string, number> = {};
    for (const name of ["constructor", "__proto__", "valueOf"]) {
        expect(record[name_key(name)]).toBeUndefined();
        record[name_key(name)] = 1;
        expect(record[name_key(name)]).toBe(1);
    }
    expect(Object.keys(record)).toHaveLength(3);
    expect(record[name_key("Constructor")]).toBe(1);
});
