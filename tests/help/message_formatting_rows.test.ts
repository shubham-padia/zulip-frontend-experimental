// @vitest-environment jsdom

import {describe, expect, it} from "vitest";

import {formatting_sections, render_example} from "../../src/help/message_formatting_rows.ts";

describe("render_example", () => {
    it("renders every example that needs no server", () => {
        const rows = formatting_sections()
            .flatMap((section) => section.rows)
            .filter((row) => row.output === "markdown" && row.markdown !== "");
        expect(rows.length).toBeGreaterThan(0);
        for (const row of rows) {
            expect(render_example(row.markdown), row.markdown).not.toBe("");
        }
    });

    it("keeps the mock ids and links to itself", () => {
        expect(render_example("#**channel name**")).toBe("<p><a>#channel name</a></p>");
        expect(render_example("#**channel name>topic name**")).toBe(
            "<p><a>#channel name &gt; topic name</a></p>",
        );
        expect(render_example("@**Joe Smith**")).toBe(
            '<p><span class="user-mention">@Joe Smith</span></p>',
        );
        expect(render_example("@**Joe Smith|0**")).toBe(
            '<p><span class="user-mention">@Joe Smith</span></p>',
        );
        expect(render_example("@**|0**")).toBe(
            '<p><span class="user-mention">@Joe Smith</span></p>',
        );
        expect(render_example("@_**Joe Smith**")).toBe(
            '<p><span class="user-mention silent">Joe Smith</span></p>',
        );
        expect(render_example("@*support team*")).toBe(
            '<p><span class="user-group-mention">@support team</span></p>',
        );
    });

    it("knows the one emoji of the examples", () => {
        const heart = render_example(":heart:");
        expect(heart).toContain("emoji-2764");
        expect(render_example("\u{2764}\u{FE0F}")).toBe(heart);
        expect(render_example(":cactus:")).toBe("<p>:cactus:</p>");
    });

    it("leaves out math until KaTeX has loaded", () => {
        expect(render_example("$$ x $$")).toBe("");
    });
});
