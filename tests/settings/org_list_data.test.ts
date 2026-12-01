import {describe, expect, it} from "vitest";

import {
    expand_url_template,
    linkify_example,
    read_linkifiers,
} from "../../src/settings/api/linkifiers.ts";
import {read_playgrounds} from "../../src/settings/api/playgrounds.ts";

describe("linkify_example", () => {
    it("links the matches of a linkifier, as the server would", () => {
        expect(
            linkify_example(
                "See #2468 and #13.",
                "#(?P<id>[0-9]+)",
                "https://github.com/zulip/zulip/issues/{id}",
            ),
        ).toEqual([
            {text: "See "},
            {text: "#2468", url: "https://github.com/zulip/zulip/issues/2468"},
            {text: " and "},
            {text: "#13", url: "https://github.com/zulip/zulip/issues/13"},
            {text: "."},
        ]);
    });

    it("shows text that does not match, or a pattern JavaScript cannot read, as is", () => {
        expect(linkify_example("nothing", "#(?P<id>[0-9]+)", "https://x/{id}")).toEqual([
            {text: "nothing"},
        ]);
        expect(linkify_example("#1", "(?P<id>[0-9]+", "https://x/{id}")).toEqual([{text: "#1"}]);
        expect(linkify_example("", "#(?P<id>[0-9]+)", "https://x/{id}")).toEqual([]);
        expect(linkify_example("ab", "x*", "https://x/")).toEqual([{text: "ab"}]);
    });
});

describe("expand_url_template", () => {
    it("expands simple and reserved expressions", () => {
        expect(
            expand_url_template("https://x/{repo}/{+path}?q={missing}", {
                repo: "a b",
                path: "c/d e",
            }),
        ).toBe("https://x/a%20b/c/d%20e?q=");
    });
});

describe("settings list readers", () => {
    it("read the register's lists, or empty ones", () => {
        const linkifier = {id: 1, pattern: "#(?P<id>[0-9]+)", url_template: "https://x/{id}"};
        const playground = {
            id: 2,
            name: "Rust playground",
            pygments_language: "Rust",
            url_template: "https://play.rust-lang.org/?code={code}",
        };
        expect(read_linkifiers({realm_linkifiers: [linkifier]})).toEqual([linkifier]);
        expect(read_linkifiers({})).toEqual([]);
        expect(read_playgrounds({realm_playgrounds: [playground]})).toEqual([playground]);
        expect(read_playgrounds({})).toEqual([]);
    });
});
