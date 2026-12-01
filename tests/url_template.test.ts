import {expect, it} from "vitest";

import {expand_url_template} from "../src/url_template.ts";

const code = "print('Hi, 100%')\n";

it("encodes a simple variable, reserved characters too", () => {
    expect(expand_url_template("https://play.example.com/?code={code}", {code})).toBe(
        "https://play.example.com/?code=print%28%27Hi%2C%20100%25%27%29%0A",
    );
});

it("keeps reserved characters and percent-encoded triplets with + and #", () => {
    expect(expand_url_template("https://x.example/{+code}", {code: "a/b?c=%41 %zz"})).toBe(
        "https://x.example/a/b?c=%41%20%25zz",
    );
    expect(expand_url_template("https://x.example/{#code}", {code: "a/b"})).toBe(
        "https://x.example/#a/b",
    );
});

it("expands the other operators", () => {
    expect(expand_url_template("https://x.example/run{?code}", {code: "a b"})).toBe(
        "https://x.example/run?code=a%20b",
    );
    expect(expand_url_template("https://x.example/run?lang=py{&code}", {code: ""})).toBe(
        "https://x.example/run?lang=py&code=",
    );
    expect(expand_url_template("https://x.example{/code}{.code}{;code}", {code: "x"})).toBe(
        "https://x.example/x.x;code=x",
    );
    expect(expand_url_template("https://x.example/{;code}", {code: ""})).toBe(
        "https://x.example/;code",
    );
});

it("cuts a value to a prefix, by characters, and ignores explode", () => {
    expect(expand_url_template("{code:3}|{code*}", {code: "é€😀x"})).toBe(
        "%C3%A9%E2%82%AC%F0%9F%98%80|%C3%A9%E2%82%AC%F0%9F%98%80x",
    );
});

it("leaves out variables without a value", () => {
    expect(expand_url_template("https://x.example/{?other,code}{other}", {code: "1"})).toBe(
        "https://x.example/?code=1",
    );
    expect(expand_url_template("https://x.example/{?other}", {code: "1"})).toBe(
        "https://x.example/",
    );
});

it("encodes a lone surrogate as the replacement character", () => {
    expect(expand_url_template("{code}", {code: "\u{D800}"})).toBe("%EF%BF%BD");
});
