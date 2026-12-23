import {beforeAll, describe, expect, it} from "vitest";

import {
    expand_reverse_template,
    reverse_linkify_text,
} from "../../src/compose/reverse_linkifier.ts";
import {load_linkifier_engine} from "../../src/markdown/linkifier_regex.ts";
import type {Linkifier} from "../../src/state/types.ts";

// As zulip/zulip's web/tests/compose_ui.test.cjs (Apache-2.0).

function linkifier(fields: Omit<Linkifier, "id">): Linkifier {
    return {id: 1, ...fields};
}

describe("reverse_linkify_text", () => {
    beforeAll(load_linkifier_engine);

    it("shortens URLs that a linkifier makes", () => {
        const linkifiers = [
            linkifier({
                pattern: String.raw`#(?P<id>\d+)`,
                url_template: "https://tracker.example.com/issue/{id}",
                reverse_template: "#{id}",
            }),
        ];
        expect(reverse_linkify_text("https://tracker.example.com/issue/42", linkifiers)).toBe(
            "#42",
        );
        expect(
            reverse_linkify_text(
                "Links https://tracker.example.com/issue/42 and https://tracker.example.com/issue/43",
                linkifiers,
            ),
        ).toBe("Links #42 and #43");
        expect(reverse_linkify_text("https://tracker.example.com/issues/42", linkifiers)).toBe(
            null,
        );
        expect(reverse_linkify_text("https://tracker.example.com/issues/", linkifiers)).toBe(null);
    });

    it("works for any URL scheme", () => {
        const linkifiers = [
            linkifier({
                pattern: String.raw`#(?P<id>\d+)`,
                url_template: "zulip://issue/{id}",
                reverse_template: "#{id}",
            }),
        ];
        expect(reverse_linkify_text("zulip://issue/42", linkifiers)).toBe("#42");
    });

    it("writes {{ and }} as braces", () => {
        const linkifiers = [
            linkifier({
                pattern: String.raw`\{(?P<id>\d+)\}`,
                url_template: "https://tracker.example.com/issue/{id}",
                reverse_template: "{{{id}}}",
            }),
        ];
        expect(reverse_linkify_text("https://tracker.example.com/issue/42", linkifiers)).toBe(
            "{42}",
        );
    });

    it("skips text that would not link back to the URL", () => {
        const linkifiers = [
            linkifier({
                pattern: "#(?P<id>.+)",
                url_template: "https://tracker.example.com/issue/{+id}",
                reverse_template: "#{id}",
            }),
        ];
        expect(reverse_linkify_text("https://tracker.example.com/issue/a%2Fb", linkifiers)).toBe(
            null,
        );
        expect(reverse_linkify_text("https://tracker.example.com/issue/a/b", linkifiers)).toBe(
            "#a/b",
        );
    });

    it("skips linkifiers whose text names what the URL does not have", () => {
        const url = "https://tracker.example.com/issue/42";
        const broken = linkifier({
            pattern: String.raw`#(?P<id>\d+)`,
            url_template: "https://tracker.example.com/issue/{id}",
            reverse_template: "#{number}",
        });
        expect(reverse_linkify_text(url, [broken])).toBe(null);
        expect(reverse_linkify_text(url, [broken, {...broken, reverse_template: "#{id}"}])).toBe(
            "#42",
        );
    });

    it("uses the first linkifier that matches", () => {
        const flutter = linkifier({
            pattern: String.raw`flutter#(?P<id>\d+)`,
            url_template: "https://github.com/zulip/zulip-flutter/pull/{id}",
            reverse_template: "flutter#{id}",
        });
        const repo = linkifier({
            pattern: "(?P<repo>[a-zA-Z0-9_-]+)#(?P<id>\\d+)",
            url_template: "https://github.com/zulip/{repo}/pull/{id}",
            reverse_template: "{repo}#{id}",
        });
        const url = "https://github.com/zulip/zulip-flutter/pull/123";
        expect(reverse_linkify_text(url, [flutter, repo])).toBe("flutter#123");
        expect(reverse_linkify_text(url, [repo, flutter])).toBe("zulip-flutter#123");
    });

    it("matches the alternative URL templates", () => {
        const linkifiers = [
            linkifier({
                pattern: String.raw`#(?P<id>\d+)`,
                url_template: "https://github.com/zulip/zulip/issues/{id}",
                reverse_template: "#{id}",
                alternative_url_templates: [
                    "https://github.com/zulip/zulip/pull/{id}",
                    "https://github.com/zulip/zulip/discussions/{id}",
                ],
            }),
        ];
        expect(reverse_linkify_text("https://github.com/zulip/zulip/issues/123", linkifiers)).toBe(
            "#123",
        );
        expect(reverse_linkify_text("https://github.com/zulip/zulip/pull/456", linkifiers)).toBe(
            "#456",
        );
        expect(
            reverse_linkify_text("https://github.com/zulip/zulip/discussions/42", linkifiers),
        ).toBe("#42");
        expect(reverse_linkify_text("https://github.com/zulip/zulip/wiki/789", linkifiers)).toBe(
            null,
        );
    });

    it("ignores linkifiers without a reverse template", () => {
        const linkifiers = [
            linkifier({
                pattern: String.raw`#(?P<id>\d+)`,
                url_template: "https://github.com/zulip/zulip/issues/{id}",
                reverse_template: null,
                alternative_url_templates: ["https://github.com/zulip/zulip/pull/{id}"],
            }),
            linkifier({
                pattern: String.raw`#(?P<id>\d+)`,
                url_template: "https://example.com/{id}",
            }),
        ];
        expect(reverse_linkify_text("https://github.com/zulip/zulip/pull/123", linkifiers)).toBe(
            null,
        );
        expect(reverse_linkify_text("https://example.com/1", linkifiers)).toBe(null);
    });

    it("handles optional groups", () => {
        const linkifiers = [
            linkifier({
                pattern: String.raw`(?P<prefix>[a-z]+-)?ZUL-(?P<id>\d+)`,
                url_template: "https://realm.com/my_realm_filter/{prefix}ZUL-{id}",
                reverse_template: "{prefix}ZUL-{id}",
            }),
        ];
        expect(reverse_linkify_text("https://realm.com/my_realm_filter/ZUL-15", linkifiers)).toBe(
            "ZUL-15",
        );
        expect(
            reverse_linkify_text("https://realm.com/my_realm_filter/abc-ZUL-15", linkifiers),
        ).toBe("abc-ZUL-15");
    });

    it("skips text that the pattern does not match", () => {
        const linkifiers = [
            linkifier({
                pattern: String.raw`#(?P<id>\d+)`,
                url_template: "https://example.com/issue/{id}",
                reverse_template: "id-{id}",
            }),
        ];
        expect(reverse_linkify_text("https://example.com/issue/42", linkifiers)).toBe(null);
    });

    it("skips patterns that JavaScript cannot compile", () => {
        const linkifiers = [
            linkifier({
                pattern: "#(?P<id>[0-9]+",
                url_template: "https://example.com/issue/{id}",
                reverse_template: "#{id}",
            }),
        ];
        expect(reverse_linkify_text("https://example.com/issue/42", linkifiers)).toBe(null);
    });
});

describe("expand_reverse_template", () => {
    it("rejects templates that name missing values", () => {
        expect(expand_reverse_template("#{id}", {})).toBeUndefined();
        expect(expand_reverse_template("#{id", {id: "1"})).toBeUndefined();
        expect(expand_reverse_template("#{}", {id: "1"})).toBeUndefined();
        expect(expand_reverse_template("{a}/{b}", {a: "x", b: ["1", "2"]})).toBe("x/1,2");
    });
});
