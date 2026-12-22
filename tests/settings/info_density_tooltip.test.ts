import {describe, expect, it} from "vitest";

import {info_density_tooltip} from "../../src/settings/controls/info_density_tooltip.ts";

describe("info_density_tooltip", () => {
    it("says what a font size button does, or why it does nothing", () => {
        const text = (action: "decrease" | "default" | "increase", value: number): string =>
            info_density_tooltip("web_font_size_px", action, value).text;
        expect(text("default", 16)).toBe("Already at default font size (16)");
        expect(info_density_tooltip("web_font_size_px", "default", 18)).toEqual({
            text: "Reset to default font size (16)",
            note: "Current font size: 18",
        });
        expect(text("increase", 16)).toBe("Change to font size 17");
        expect(text("increase", 20)).toBe("Already at maximum font size (20)");
        expect(text("increase", 22)).toBe("Already above recommended maximum font size (20)");
        expect(text("decrease", 22)).toBe("Change to font size 20");
        expect(text("decrease", 12)).toBe("Already at minimum font size (12)");
        expect(text("decrease", 10)).toBe("Already below recommended minimum font size (12)");
    });

    it("says what a line spacing button does, or why it does nothing", () => {
        const text = (action: "decrease" | "default" | "increase", value: number): string =>
            info_density_tooltip("web_line_height_percent", action, value).text;
        expect(text("default", 140)).toBe("Already at default line spacing");
        expect(info_density_tooltip("web_line_height_percent", "default", 149)).toEqual({
            text: "Reset to default line spacing",
            note: "Current line spacing: +1",
        });
        expect(text("increase", 140)).toBe("Change to +1 line spacing");
        expect(text("decrease", 149)).toBe("Change to default line spacing");
        expect(text("increase", 158)).toBe("Already at maximum line spacing");
        expect(text("increase", 170)).toBe("Already above recommended maximum line spacing");
        expect(text("decrease", 122)).toBe("Already at minimum line spacing");
        expect(text("decrease", 110)).toBe("Already below recommended minimum line spacing");
    });
});
