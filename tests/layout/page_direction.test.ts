// @vitest-environment jsdom

import {afterEach, describe, expect, it} from "vitest";

import {aligned_left, isolated_name, reading_order_key} from "../../src/layout/page_direction.ts";

afterEach(() => {
    document.documentElement.dir = "ltr";
});

describe("page_direction", () => {
    it("swaps the left and right arrows on a right-to-left page", () => {
        expect(reading_order_key("ArrowLeft")).toBe("ArrowLeft");
        document.documentElement.dir = "rtl";
        expect(reading_order_key("ArrowLeft")).toBe("ArrowRight");
        expect(reading_order_key("ArrowRight")).toBe("ArrowLeft");
        expect(reading_order_key("ArrowUp")).toBe("ArrowUp");
    });

    it("isolates names on a right-to-left page only", () => {
        expect(isolated_name("design")).toBe("design");
        document.documentElement.dir = "rtl";
        expect(isolated_name("design")).toBe("\u{2068}design\u{2069}");
    });

    it("lines up with the start or end edge, inside the window", () => {
        // jsdom's window is 1024px wide.
        const anchor = {left: 300, right: 340};
        expect(aligned_left(anchor, 200, "start", 8)).toBe(300);
        expect(aligned_left(anchor, 200, "end", 8)).toBe(140);
        expect(aligned_left(anchor, 400, "end", 8)).toBe(8);
        expect(aligned_left({left: 1000, right: 1020}, 200, "start", 8)).toBe(816);
        document.documentElement.dir = "rtl";
        expect(aligned_left(anchor, 200, "start", 8)).toBe(140);
        expect(aligned_left(anchor, 200, "end", 8)).toBe(300);
    });
});
