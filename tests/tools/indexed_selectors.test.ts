import {expect, it} from "vitest";

import {index_selectors} from "../../tools/indexed_selectors.ts";

function indexed(selector: string): string {
    return index_selectors(`${selector}{margin:0}`).replace("{margin:0}", "");
}

it("writes out the list that a selector ends in", () => {
    expect(indexed(":is(.a, .b):hover")).toBe(".a:hover,.b:hover");
    expect(indexed(".row > :is(.a, .b):not(:disabled)::before")).toBe(
        ".row > .a:not(:disabled)::before,.row > .b:not(:disabled)::before",
    );
    expect(indexed(".text :is(p, ul)")).toBe(".text p,.text ul");
    expect(indexed(":hover:is(.a, .b)")).toBe(":hover.a,:hover.b");
    expect(indexed(".c,:is(.a, .b):hover")).toBe(".c,.a:hover,.b:hover");
    expect(indexed(":is(.x .a, .x .b):hover")).toBe(".x .a:hover,.x .b:hover");
    expect(indexed(":is(:is(.a, .b):focus, .c:focus):hover")).toBe(
        ".a:focus:hover,.b:focus:hover,.c:focus:hover",
    );
});

it.each([
    // The browser finds these by their class.
    ".a:is(:hover, :focus)",
    ":is(.a, .b) > .c",
    // Each part would lose the specificity of the highest.
    ":is(.a, .a.b):hover",
    ":is(p, .a)",
    // These would find fewer elements.
    ".x :is(.y .a, .y .b)",
    // Not a tag's place.
    ":hover:is(p, ul)",
    // One that a browser doesn't know would drop the rule.
    ":is(.a:-moz-focusring, .b:focus)",
    ".a:not(:is(.b, .c))",
])("keeps %s", (selector) => {
    expect(indexed(selector)).toBe(selector);
});

it("keeps rules in at-rules in their place", () => {
    expect(index_selectors("@media print{:is(.a,.b):hover{margin:0}.c{margin:0}}")).toBe(
        "@media print{.a:hover,.b:hover{margin:0}.c{margin:0}}",
    );
});
