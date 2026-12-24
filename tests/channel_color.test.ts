import {expect, it} from "vitest";

import {
    channel_color_palette,
    channel_name_color,
    vivid_channel_color,
} from "../src/channel_color.ts";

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

// The WCAG contrast of two #rrggbb colors.
function luminance(color: string): number {
    const [red, green, blue] = [1, 3, 5].map((start) => {
        const value = Number.parseInt(color.slice(start, start + 2), 16) / 255;
        return value <= 0.040_45 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
}

function contrast(a: string, b: string): number {
    const [darker, lighter] = [luminance(a), luminance(b)].toSorted((x, y) => x - y);
    return (lighter! + 0.05) / (darker! + 0.05);
}

// As the color-mix() of the Inbox's bars.
function tint(color: string, share: number, surface: string): string {
    const mixed = [1, 3, 5].map((start) => {
        const [over, under] = [color, surface].map((hex) =>
            Number.parseInt(hex.slice(start, start + 2), 16),
        );
        return Math.round(over! * share + under! * (1 - share))
            .toString(16)
            .padStart(2, "0");
    });
    return `#${mixed.join("")}`;
}

it("gives channel names enough contrast on a tint of their color", () => {
    const colors = channel_color_palette.flat();
    for (const color of [...colors, "#000000", "#ffffff", "#00ff00", "#0000ff", "#ffff00"]) {
        const vivid = vivid_channel_color(color);
        const light = contrast(channel_name_color(color, "light"), tint(vivid, 0.16, "#ffffff"));
        const dark = contrast(channel_name_color(color, "dark"), tint(vivid, 0.28, "#1e2433"));
        expect(light, `${color} in light`).toBeGreaterThanOrEqual(4.5);
        expect(dark, `${color} in dark`).toBeGreaterThanOrEqual(4.5);
    }
});

it("keeps a name's color that it cannot read, or that is missing", () => {
    expect(channel_name_color(undefined, "light")).toBeUndefined();
    expect(channel_name_color("hsl(0deg 0% 50%)", "light")).toBe("hsl(0deg 0% 50%)");
});

it("gives channel signs a contrast of 3:1 on their tile", () => {
    // The shares of .channel-sign in icons.css.
    for (const color of channel_color_palette.flat()) {
        const vivid = vivid_channel_color(color);
        const light = contrast(tint(vivid, 0.72, "#000000"), tint(vivid, 0.15, "#ffffff"));
        const dark = contrast(tint(vivid, 0.4, "#ffffff"), tint(vivid, 0.36, "#1e2433"));
        const frame = contrast(tint(vivid, 0.4, "#ffffff"), tint(vivid, 0.36, "#1f2f5c"));
        expect(light, `${color} in light`).toBeGreaterThanOrEqual(3);
        expect(dark, `${color} in dark`).toBeGreaterThanOrEqual(3);
        expect(frame, `${color} on the frame`).toBeGreaterThanOrEqual(3);
    }
});
