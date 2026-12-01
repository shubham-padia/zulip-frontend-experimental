import {expect, it} from "vitest";

import {vivid_channel_color} from "../src/channel_color.ts";

it("deepens Zulip's pastel channel colors, keeping their hue", () => {
    // Zulip's default palette: green, blue, purple, pink, yellow.
    expect(vivid_channel_color("#76ce90")).toBe("#42c071");
    expect(vivid_channel_color("#a6c7e5")).toBe("#67abe6");
    expect(vivid_channel_color("#b0a5fd")).toBe("#a292ff");
    expect(vivid_channel_color("#e79ab5")).toBe("#f175a6");
    expect(vivid_channel_color("#fae589")).toBe("#bfa300");
});

it("keeps colors that are already vivid", () => {
    expect(vivid_channel_color("#7c5cff")).toBe("#7c5cff");
    expect(vivid_channel_color("#E4523D")).toBe("#e4523d");
});

it("keeps grays gray", () => {
    expect(vivid_channel_color("#c2c2c2")).toBe("#c2c2c2");
    expect(vivid_channel_color("#c8bebf")).toBe("#c8bebf");
});

it("keeps colors it cannot read", () => {
    expect(vivid_channel_color("hsl(0deg 0% 50%)")).toBe("hsl(0deg 0% 50%)");
    expect(vivid_channel_color(undefined)).toBe(undefined);
});
