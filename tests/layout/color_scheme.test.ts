import {describe, expect, it} from "vitest";

import {color_scheme_css} from "../../src/layout/color_scheme.ts";

describe("color_scheme_css", () => {
    it("forces the dark or light theme, or follows the system", () => {
        expect(color_scheme_css(2)).toBe("dark");
        expect(color_scheme_css(3)).toBe("light");
        expect(color_scheme_css(1)).toBe("");
        expect(color_scheme_css(undefined)).toBe("");
    });
});
