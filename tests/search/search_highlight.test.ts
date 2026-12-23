// @vitest-environment jsdom

import {describe, expect, it} from "vitest";

import {highlighted_topic_parts} from "../../src/search/search_highlight.ts";

describe("highlighted_topic_parts", () => {
    it("splits a topic into the parts the server highlighted", () => {
        expect(
            highlighted_topic_parts(
                '<span class="highlight">Lunch</span> plans for <span class="highlight">lunch</span>',
            ),
        ).toEqual([
            {text: "Lunch", highlight: true},
            {text: " plans for ", highlight: false},
            {text: "lunch", highlight: true},
        ]);
    });

    it("keeps markup as text, never as HTML", () => {
        expect(highlighted_topic_parts("a &lt;b&gt; <img src=x onerror=alert(1)>c")).toEqual([
            {text: "a <b> c", highlight: false},
        ]);
        expect(highlighted_topic_parts('<span class="highlight"><b>bo</b>ld</span>')).toEqual([
            {text: "bold", highlight: true},
        ]);
        expect(highlighted_topic_parts("")).toEqual([]);
    });
});
