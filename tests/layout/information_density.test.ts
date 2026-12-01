import {describe, expect, it} from "vitest";

import {information_density_css} from "../../src/layout/information_density.ts";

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
