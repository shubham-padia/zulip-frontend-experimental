// Adapted from zulip/zulip's web/tests/alert_words.test.cjs
// (Apache-2.0).

import {describe, expect, it} from "vitest";

import {
    alert_words_to_highlight,
    highlight_alert_words,
} from "../../src/rendered_markdown/alert_words.ts";

const words = alert_words_to_highlight([
    "alertone",
    "alerttwo",
    "alertthree",
    "al*rt.*s",
    ".+",
    "emoji",
    "FD&C",
    "<3",
    ">8",
    "5'11\"",
]);

function highlight(content: string): string {
    return highlight_alert_words(content, words);
}

describe("alert_words_to_highlight", () => {
    it("puts longer words first, without changing its argument", () => {
        const settings_words = ["a", "abc", "ab"];
        expect(alert_words_to_highlight(settings_words)).toEqual(["abc", "ab", "a"]);
        expect(settings_words).toEqual(["a", "abc", "ab"]);
        expect(words).toEqual([
            "alertthree",
            "alertone",
            "alerttwo",
            "al*rt.*s",
            "emoji",
            `5'11"`,
            "FD&C",
            ".+",
            "<3",
            ">8",
        ]);
    });
});

describe("highlight_alert_words", () => {
    it("leaves content without alert words alone", () => {
        expect(highlight("<p>a message</p>")).toBe("<p>a message</p>");
        expect(highlight("<p>another alertthreemessage</p>")).toBe(
            "<p>another alertthreemessage</p>",
        );
        expect(highlight_alert_words("<p>alertone</p>", [])).toBe("<p>alertone</p>");
    });

    it("highlights words in any case", () => {
        expect(highlight("<p>another alertone message</p>")).toBe(
            "<p>another <span class='alert-word'>alertone</span> message</p>",
        );
        expect(highlight("<p>another ALERTtwo message</p>")).toBe(
            "<p>another <span class='alert-word'>ALERTtwo</span> message</p>",
        );
        expect(highlight("<p>another emoji alertone and then alerttwo</p>")).toBe(
            "<p>another <span class='alert-word'>emoji</span> <span class='alert-word'>alertone</span> and then <span class='alert-word'>alerttwo</span></p>",
        );
    });

    it("matches regular expression characters literally", () => {
        expect(highlight("<p>gotta al*rt.*s all</p>")).toBe(
            "<p>gotta <span class='alert-word'>al*rt.*s</span> all</p>",
        );
    });

    it("highlights only whole words", () => {
        expect(highlight("<p>http://www.google.com/alertone/me</p>")).toBe(
            "<p>http://www.google.com/alertone/me</p>",
        );
        expect(highlight("<p>still alertone? me</p>")).toBe(
            "<p>still <span class='alert-word'>alertone</span>? me</p>",
        );
        expect(highlight("<p>alertones alerttwo alerttwo alertthreez</p>")).toBe(
            "<p>alertones <span class='alert-word'>alerttwo</span> <span class='alert-word'>alerttwo</span> alertthreez</p>",
        );
    });

    it("does not change text inside a tag", () => {
        expect(
            highlight(
                '<p>now with link <a href="http://www.alerttwo.us/foo/bar" target="_blank" title="http://www.alerttwo.us/foo/bar">www.alerttwo.us/foo/bar</a></p>',
            ),
        ).toBe(
            '<p>now with link <a href="http://www.alerttwo.us/foo/bar" target="_blank" title="http://www.alerttwo.us/foo/bar">www.<span class=\'alert-word\'>alerttwo</span>.us/foo/bar</a></p>',
        );
        expect(
            highlight(
                '<p>I <img alt=":heart:" class="emoji" src="/static/generated/emoji/images/emoji/unicode/2764.png" title="heart"> emoji!</p>',
            ),
        ).toBe(
            '<p>I <img alt=":heart:" class="emoji" src="/static/generated/emoji/images/emoji/unicode/2764.png" title="heart"> <span class=\'alert-word\'>emoji</span>!</p>',
        );
    });

    it("matches HTML-escaped characters", () => {
        expect(highlight(`<p>FD&amp;C &lt;3 &gt;8 5'11" 5&#39;11&quot;</p>`)).toBe(
            `<p><span class='alert-word'>FD&amp;C</span> <span class='alert-word'>&lt;3</span> <span class='alert-word'>&gt;8</span> <span class='alert-word'>5'11"</span> <span class='alert-word'>5&#39;11&quot;</span></p>`,
        );
    });
});
