import {describe, expect, it} from "vitest";

import type {MarkdownHelpers} from "../../src/markdown/markdown.ts";
import {parse} from "../../src/markdown/markdown.ts";

const helpers: MarkdownHelpers = {
    get_actual_name_from_user_id: () => undefined,
    get_user_id_from_name: () => undefined,
    is_valid_full_name_and_user_id: () => false,
    my_user_id: () => 11,
    is_valid_user_id: () => false,
    get_user_group_from_name: () => undefined,
    is_member_of_user_group: () => false,
    get_stream_by_name: (name) => ({stream_id: 9, name}),
    is_empty_topic_only_channel: () => false,
    stream_hash: () => "#narrow/channel/9",
    stream_topic_hash: () => "#narrow/channel/9/topic/t",
    get_topic_display_name: (topic) => topic,
    get_linkifiers: () => [],
    should_translate_emoticons: () => false,
    get_emoji_name: () => undefined,
    get_emoji_codepoint: () => undefined,
    get_realm_emoji_url: () => undefined,
};

function html(content: string): string | undefined {
    return parse(content, helpers)?.content;
}

describe("parse", () => {
    it("flags a topic wildcard mention", () => {
        expect(parse("@**topic**", helpers)).toEqual({
            content: '<p><span class="topic-mention">@topic</span></p>',
            flags: ["read", "topic_wildcard_mentioned"],
        });
    });

    it("ends code spans of only spaces where the backend does", () => {
        expect(html("` ` x y`")).toBe("<p><code> </code> x y`</p>");
        expect(html("a `  ` `x y`")).toBe("<p>a <code>  </code> <code>x y</code></p>");
        expect(html("``a`")).toBe("<p><code>`a</code></p>");
        expect(html("` a `")).toBe("<p><code> a </code></p>");
    });

    it("keeps backslashes, as the backend", () => {
        expect(html(String.raw`¯\_(ツ)_/¯`)).toBe(String.raw`<p>¯\_(ツ)_/¯</p>`);
        expect(html(String.raw`1\. \*no\*`)).toBe(String.raw`<p>1\. \<em>no\</em></p>`);
        expect(html("\\`code\\`")).toBe("<p>\\`code\\`</p>");
    });

    it("tells strong text and emphasis apart where the backend does", () => {
        expect(html("*a **b** c*")).toBe("<p><em>a <strong>b</strong> c</em></p>");
        expect(html("**a *b* c**")).toBe("<p><strong>a <em>b</em> c</strong></p>");
        expect(html("***both***")).toBe("<p><strong><em>both</em></strong></p>");
        expect(html("2*3 **bold**")).toBe("<p>2*3 <strong>bold</strong></p>");
        expect(html("*a^b* and *a *")).toBe("<p>*a^b* and *a *</p>");
    });

    it.each([
        ["https://a.b/Foo_(x)_(y)", ""],
        ["https://a.b/c?d=(1)", ""],
        ["https://a.b/c(d", ""],
        ["https://a.b/c", ")."],
        ["https://a.b/(c)", ")"],
        ["https://a.b/c", "?"],
        ["https://a.b/c", "!"],
    ])("links %s before %s", (url, rest) => {
        expect(html(url + rest)).toBe(`<p><a href="${url}">${url}</a>${rest}</p>`);
    });

    it("renders a backtick before thousands of spaces in no time", () => {
        // Trying every split of the spaces would take minutes.
        const spaces = " ".repeat(9000);
        expect(parse(`\`${spaces}!`, helpers)?.content).toBe(`<p>\`${spaces}!</p>`);
    });

    it("passes on errors other than backend-only syntax", () => {
        const error = new Error("broken helper");
        expect(() =>
            parse("@**Iago**", {
                ...helpers,
                get_user_id_from_name() {
                    throw error;
                },
            }),
        ).toThrow(error);
    });
});
