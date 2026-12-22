// The user's font size and line spacing settings, as the CSS
// variables that size the app's text, as zulip/zulip's
// web/src/information_density.ts sets them (Apache-2.0). Sizes in
// the app's CSS are steps from --base-font-size-px and use
// --base-line-height-unitless, so these scale the whole app.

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

// The window widths from which the sidebars show as columns: Zulip's
// md and xl breakpoints, which it gives in em, in its cq_md_min and
// cq_xl_min.
export function sidebar_breakpoints_px(font_size_px: number | undefined): {
    left: number;
    right: number;
} {
    const default_px = information_density_values.web_font_size_px.default;
    const scale = (font_size_px ?? default_px) / default_px;
    return {left: 768 * scale, right: 1200 * scale};
}
