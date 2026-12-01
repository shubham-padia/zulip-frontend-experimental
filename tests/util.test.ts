import {expect, it} from "vitest";

import {escape_html, same_ids} from "../src/util.ts";

it("compares lists of ids in order", () => {
    expect(same_ids([], [])).toBe(true);
    expect(same_ids([1, 2], [1, 2])).toBe(true);
    expect(same_ids([1, 2], [2, 1])).toBe(false);
    expect(same_ids([1], [1, 2])).toBe(false);
});

it("escapes text for HTML", () => {
    expect(escape_html(`<a href="x">Tom & Jerry's</a>`)).toBe(
        "&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&#39;s&lt;/a&gt;",
    );
});
