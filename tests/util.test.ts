import {describe, expect, it} from "vitest";

import {is_typing_target, same_ids} from "../src/util.ts";

it("compares lists of ids in order", () => {
    expect(same_ids([], [])).toBe(true);
    expect(same_ids([1, 2], [1, 2])).toBe(true);
    expect(same_ids([1, 2], [2, 1])).toBe(false);
    expect(same_ids([1], [1, 2])).toBe(false);
});

describe("is_typing_target", () => {
    it("is true for fields that take text", () => {
        const text = document.createElement("input");
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        const editable = document.createElement("div");
        editable.contentEditable = "true";
        // jsdom does not compute isContentEditable.
        Object.defineProperty(editable, "isContentEditable", {value: true});
        expect(is_typing_target(text)).toBe(true);
        expect(is_typing_target(document.createElement("textarea"))).toBe(true);
        expect(is_typing_target(document.createElement("select"))).toBe(true);
        expect(is_typing_target(editable)).toBe(true);
        expect(is_typing_target(checkbox)).toBe(false);
        expect(is_typing_target(document.createElement("button"))).toBe(false);
        expect(is_typing_target(null)).toBe(false);
    });
});
