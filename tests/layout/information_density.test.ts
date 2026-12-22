import {describe, expect, it} from "vitest";

import {information_density_css, min_width_query} from "../../src/layout/information_density.ts";

describe("information_density_css", () => {
    it("sizes text as designed at Zulip's defaults", () => {
        expect(information_density_css(16, 140)).toEqual({
            "--base-font-size-px": "15px",
            "--base-line-height-unitless": "1.4",
        });
        expect(information_density_css(undefined, undefined)).toEqual({
            "--base-font-size-px": "15px",
            "--base-line-height-unitless": "1.4",
        });
    });

    it("moves the font size by the setting's change, and sets the line height", () => {
        expect(information_density_css(20, 158)).toEqual({
            "--base-font-size-px": "19px",
            "--base-line-height-unitless": "1.58",
        });
        expect(information_density_css(12, 122)).toEqual({
            "--base-font-size-px": "11px",
            "--base-line-height-unitless": "1.22",
        });
    });
});

describe("min_width_query", () => {
    it("asks for a wider window when the text is larger", () => {
        expect(min_width_query(768, undefined)).toBe("(width >= 768px)");
        expect(min_width_query(1200, 16)).toBe("(width >= 1200px)");
        expect(min_width_query(768, 20)).toBe("(width >= 972.8px)");
        expect(min_width_query(768, 12)).toBe("(width >= 563.2px)");
    });
});
