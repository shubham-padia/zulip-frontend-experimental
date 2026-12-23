import {expect, it} from "vitest";

import {info_density_tooltip} from "../../../src/settings/controls/info_density_tooltip.ts";

it("tells what a font size button does now", () => {
    const tooltip = (value: number, action: "default" | "decrease" | "increase"): object =>
        info_density_tooltip("web_font_size_px", value, action);
    expect(tooltip(16, "increase")).toEqual({text: "Change to font size 17"});
    expect(tooltip(16, "decrease")).toEqual({text: "Change to font size 15"});
    expect(tooltip(16, "default")).toEqual({text: "Already at default font size (16)"});
    expect(tooltip(18, "default")).toEqual({
        text: "Reset to default font size (16)",
        note: "Current font size: 18",
    });
    expect(tooltip(20, "increase")).toEqual({text: "Already at maximum font size (20)"});
    expect(tooltip(24, "increase")).toEqual({
        text: "Already above recommended maximum font size (20)",
    });
    expect(tooltip(24, "decrease")).toEqual({text: "Change to font size 20"});
    expect(tooltip(12, "decrease")).toEqual({text: "Already at minimum font size (12)"});
    expect(tooltip(10, "decrease")).toEqual({
        text: "Already below recommended minimum font size (12)",
    });
});

it("tells what a line spacing button does now, in steps from the default", () => {
    const tooltip = (value: number, action: "default" | "decrease" | "increase"): object =>
        info_density_tooltip("web_line_height_percent", value, action);
    expect(tooltip(140, "increase")).toEqual({text: "Change to +1 line spacing"});
    expect(tooltip(149, "decrease")).toEqual({text: "Change to default line spacing"});
    expect(tooltip(140, "default")).toEqual({text: "Already at default line spacing"});
    expect(tooltip(122, "default")).toEqual({
        text: "Reset to default line spacing",
        note: "Current line spacing: -2",
    });
    expect(tooltip(158, "increase")).toEqual({text: "Already at maximum line spacing"});
    expect(tooltip(200, "increase")).toEqual({
        text: "Already above recommended maximum line spacing",
    });
    expect(tooltip(122, "decrease")).toEqual({text: "Already at minimum line spacing"});
    expect(tooltip(100, "decrease")).toEqual({
        text: "Already below recommended minimum line spacing",
    });
});
