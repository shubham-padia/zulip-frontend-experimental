// The user's font size and line spacing settings, as the CSS
// variables that size the app's text, as zulip/zulip's
// web/src/information_density.ts sets them (Apache-2.0). Sizes in
// the app's CSS are steps from --base-font-size-px and use
// --base-line-height-unitless, so these scale the whole app.

import {z} from "zod/mini";

import type {SettingsData} from "../settings/settings_data.ts";
import {read_user_setting} from "../settings/settings_data.ts";
import {information_density_values} from "../settings/user_settings_fields.ts";

// The app's design sets text at 15px where Zulip's default font size
// of 16px does, so that the default looks as designed; another font
// size moves it by as many pixels as it moves Zulip's.
const DESIGN_FONT_SIZE_PX = 15;

// The app's text size for the user's setting.
export function design_font_size_px(font_size_px: number | undefined): number {
    const default_px = information_density_values.web_font_size_px.default;
    return DESIGN_FONT_SIZE_PX + (font_size_px ?? default_px) - default_px;
}

// The CSS's --scaled-px, in pixels: what a pixel of the default size
// comes to at the user's font size.
export function scaled_px(font_size_px: number | undefined): number {
    return design_font_size_px(font_size_px) / DESIGN_FONT_SIZE_PX;
}

export function information_density_css(
    font_size_px: number | undefined,
    line_height_percent: number | undefined,
): {"--base-font-size-px": string; "--base-line-height-unitless": string} {
    const line_height =
        line_height_percent ?? information_density_values.web_line_height_percent.default;
    return {
        "--base-font-size-px": `${design_font_size_px(font_size_px)}px`,
        "--base-line-height-unitless": `${line_height / 100}`,
    };
}

export function user_font_size_px(settings_data: SettingsData): number | undefined {
    return read_user_setting(settings_data, "web_font_size_px", z.number());
}

// A media query for windows with room for what takes min_width_px at
// the default font size, and more with larger text. As zulip/zulip's
// container_breakpoints in web/src/css_variables.ts (Apache-2.0), and
// the same as an "app" container query in the style sheets for
// min_width_px / DESIGN_FONT_SIZE_PX em.
export function min_width_query(min_width_px: number, font_size_px: number | undefined): string {
    const width_px = min_width_px * scaled_px(font_size_px);
    // Without the noise of the multiplication, such as 972.8000000000001.
    return `(width >= ${Number(width_px.toFixed(2))}px)`;
}
