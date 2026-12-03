import {describe, expect, it} from "vitest";

import {compile_url_template, expand_url_template} from "../../src/compose/url_template.ts";

// Examples from RFC 6570.
const values = {
    var: "value",
    hello: "Hello World!",
    path: "/foo/bar",
    list: ["red", "green", "blue"],
    empty: "",
};

describe("expand_url_template", () => {
    it("expands each kind of expression", () => {
        const cases: [string, string][] = [
            ["{var}", "value"],
            ["{hello}", "Hello%20World%21"],
            ["{+hello}", "Hello%20World!"],
            ["{+path}/here", "/foo/bar/here"],
            ["{#path}", "#/foo/bar"],
            ["{.var}", ".value"],
            ["{/var}", "/value"],
            ["{;var}", ";var=value"],
            ["{;empty}", ";empty"],
            ["{?var,empty}", "?var=value&empty="],
            ["{&var}", "&var=value"],
            ["{var:3}", "val"],
            ["{list}", "red,green,blue"],
            ["{list*}", "red,green,blue"],
            ["{/list*}", "/red/green/blue"],
            ["{?list*}", "?list=red&list=green&list=blue"],
            ["{undefined}", ""],
            ["x{?undefined}", "x"],
        ];
        for (const [template, expected] of cases) {
            expect(expand_url_template(template, values), template).toBe(expected);
        }
        expect(expand_url_template("{list}", {list: []})).toBe("");
    });
});

describe("compile_url_template", () => {
    it("finds the values that expand to a URL", () => {
        const template = compile_url_template("https://example.com/{repo}/pull/{id}");
        expect(template.match("https://example.com/zulip/pull/12")).toEqual({
            repo: "zulip",
            id: "12",
        });
        expect(template.match("https://example.com/zulip/issues/12")).toBe(null);
        expect(template.expand({repo: "zulip", id: "12"})).toBe(
            "https://example.com/zulip/pull/12",
        );
    });

    it("decodes the values", () => {
        expect(compile_url_template("/a/{x}").match("/a/b%2Fc")).toEqual({x: "b/c"});
        expect(compile_url_template("/a/{x}").match("/a/%E0%A4%A")).toEqual({x: "%E0%A4%A"});
        expect(compile_url_template("/a/{x}").match("/a/1,2")).toEqual({x: ["1", "2"]});
    });

    it("matches query, prefix and exploded expressions", () => {
        expect(compile_url_template("/s{?q,lang}").match("/s?q=cat&lang=en")).toEqual({
            q: "cat",
            lang: "en",
        });
        expect(compile_url_template("{x:2}/{x}").match("ab/abcd")).toEqual({x: "abcd"});
        expect(compile_url_template("{/list*}").match("/a/b")).toEqual({list: ["a/b"]});
    });
});
