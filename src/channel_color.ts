// The color that marks a channel on screen, from the color the user
// picked for it. Zulip's palette (see stream_color.ts) is pastel, so
// tints mixed from it read as gray. Frosted marks channels with
// vivid colors, so this keeps the picked hue and deepens it in
// OKLCH, where lightness and chroma change without moving the hue,
// as zulip/zulip's stream_color.get_recipient_bar_color adjusts
// colors for the dark theme.

// Zulip's channel color palette, from stream_color.ts, by rows.
export const channel_color_palette = [
    ["#a47462", "#c2726a", "#e4523d", "#e7664d", "#ee7e4a", "#f4ae55"],
    ["#76ce90", "#53a063", "#94c849", "#bfd56f", "#fae589", "#f5ce6e"],
    ["#a6dcbf", "#addfe5", "#a6c7e5", "#4f8de4", "#95a5fd", "#b0a5fd"],
    ["#c2c2c2", "#c8bebf", "#c6a8ad", "#e79ab5", "#bd86e5", "#9987e1"],
];

type Oklch = {l: number; c: number; h: number};

// Grays, such as #c2c2c2, stay gray: their hue is noise.
const MIN_CHROMA = 0.03;
const CHROMA_SCALE = 2;
const MAX_CHROMA = 0.16;
// As light as Frosted's own channel colors, so that tints and icons
// made from it are as strong.
const MAX_LIGHTNESS = 0.72;
const MIN_LIGHTNESS = 0.5;
const MAX_NAME_LIGHTNESS = 0.45;
const DARK_THEME_NAME_LIGHTNESS = 0.82;
const DARK_THEME_NAME_MAX_CHROMA = 0.12;

function to_linear(channel: number): number {
    return channel <= 0.040_45 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function from_linear(channel: number): number {
    return channel <= 0.003_130_8 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055;
}

function parse_hex(color: string): [number, number, number] | undefined {
    const match = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(color);
    if (match === null) {
        return undefined;
    }
    const [, red = "", green = "", blue = ""] = match;
    return [
        Number.parseInt(red, 16) / 255,
        Number.parseInt(green, 16) / 255,
        Number.parseInt(blue, 16) / 255,
    ];
}

function to_hex(rgb: [number, number, number]): string {
    return (
        "#" +
        rgb
            .map((channel) =>
                Math.round(Math.min(1, Math.max(0, channel)) * 255)
                    .toString(16)
                    .padStart(2, "0"),
            )
            .join("")
    );
}

// From Björn Ottosson's OKLab definition.
function srgb_to_oklch([red, green, blue]: [number, number, number]): Oklch {
    const r = to_linear(red);
    const g = to_linear(green);
    const b = to_linear(blue);
    const l = Math.cbrt(0.412_221_470_8 * r + 0.536_332_536_3 * g + 0.051_445_992_9 * b);
    const m = Math.cbrt(0.211_903_498_2 * r + 0.680_699_545_1 * g + 0.107_396_956_6 * b);
    const s = Math.cbrt(0.088_302_461_9 * r + 0.281_718_837_6 * g + 0.629_978_700_5 * b);
    const lightness = 0.210_454_255_3 * l + 0.793_617_785 * m - 0.004_072_046_8 * s;
    const a = 1.977_998_495_1 * l - 2.428_592_205 * m + 0.450_593_709_9 * s;
    const bb = 0.025_904_037_1 * l + 0.782_771_766_2 * m - 0.808_675_766 * s;
    return {l: lightness, c: Math.hypot(a, bb), h: Math.atan2(bb, a)};
}

// Linear sRGB, which may fall outside [0, 1].
function oklch_to_linear_srgb({l: lightness, c, h}: Oklch): [number, number, number] {
    const a = c * Math.cos(h);
    const b = c * Math.sin(h);
    const l = (lightness + 0.396_337_777_4 * a + 0.215_803_757_3 * b) ** 3;
    const m = (lightness - 0.105_561_345_8 * a - 0.063_854_172_8 * b) ** 3;
    const s = (lightness - 0.089_484_177_5 * a - 1.291_485_548 * b) ** 3;
    return [
        4.076_741_662_1 * l - 3.307_711_591_3 * m + 0.230_969_929_2 * s,
        -1.268_438_004_6 * l + 2.609_757_401_1 * m - 0.341_319_396_5 * s,
        -0.004_196_086_3 * l - 0.703_418_614_7 * m + 1.707_614_701 * s,
    ];
}

function in_gamut(rgb: [number, number, number]): boolean {
    return rgb.every((channel) => channel >= -1e-4 && channel <= 1 + 1e-4);
}

// The closest color that sRGB has, with a lower chroma if need be, but
// the same lightness and hue.
function oklch_to_hex({l, c, h}: Oklch): string {
    let low = 0;
    let high = c;
    if (!in_gamut(oklch_to_linear_srgb({l, c, h}))) {
        for (let step = 0; step < 20; step += 1) {
            const middle = (low + high) / 2;
            if (in_gamut(oklch_to_linear_srgb({l, c: middle, h}))) {
                low = middle;
            } else {
                high = middle;
            }
        }
        high = low;
    }
    const [red, green, blue] = oklch_to_linear_srgb({l, c: high, h});
    return to_hex([from_linear(red), from_linear(green), from_linear(blue)]);
}

// Colors that are not #rrggbb are kept as they are.
export function vivid_channel_color(color: string): string;
export function vivid_channel_color(color: string | undefined): string | undefined;
export function vivid_channel_color(color: string | undefined): string | undefined {
    if (color === undefined) {
        return undefined;
    }
    const rgb = parse_hex(color);
    if (rgb === undefined) {
        return color;
    }
    const original = srgb_to_oklch(rgb);
    if (original.c < MIN_CHROMA) {
        return color;
    }
    const lightness = Math.min(MAX_LIGHTNESS, Math.max(MIN_LIGHTNESS, original.l));
    const chroma = Math.max(original.c, Math.min(MAX_CHROMA, original.c * CHROMA_SCALE));
    return oklch_to_hex({l: lightness, c: chroma, h: original.h});
}

// The channel's color for a line icon on the page. In the light theme
// it is as dark as --color-tile-icon, since most of the palette has less
// than the 3:1 of contrast with white that an icon needs.
export function channel_icon_color(color: string): string;
export function channel_icon_color(color: string | undefined): string | undefined;
export function channel_icon_color(color: string | undefined): string | undefined {
    const vivid = vivid_channel_color(color);
    return vivid === undefined
        ? undefined
        : `light-dark(color-mix(in srgb, ${vivid} 76%, hsl(0deg 0% 0%)), ${vivid})`;
}

// The channel's color for its name on a tint of the color, where it
// has to be darker, or lighter in the dark theme, to read well.
export function channel_name_color(color: string, theme: "light" | "dark"): string;
export function channel_name_color(
    color: string | undefined,
    theme: "light" | "dark",
): string | undefined;
export function channel_name_color(
    color: string | undefined,
    theme: "light" | "dark",
): string | undefined {
    if (color === undefined) {
        return undefined;
    }
    const rgb = parse_hex(vivid_channel_color(color));
    if (rgb === undefined) {
        return color;
    }
    const {l, c, h} = srgb_to_oklch(rgb);
    return oklch_to_hex(
        theme === "light"
            ? {l: Math.min(l * 0.85, MAX_NAME_LIGHTNESS), c, h}
            : // The tint of a very light gray is lighter too.
              {
                  l: Math.max(DARK_THEME_NAME_LIGHTNESS, l * 0.95),
                  c: Math.min(c, DARK_THEME_NAME_MAX_CHROMA),
                  h,
              },
    );
}
