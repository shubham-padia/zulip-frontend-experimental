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

export function information_density_css(
    font_size_px: number | undefined,
    line_height_percent: number | undefined,
): {"--base-font-size-px": string; "--base-line-height-unitless": string} {
    const font_size = font_size_px ?? information_density_values.web_font_size_px.default;
    const line_height =
        line_height_percent ?? information_density_values.web_line_height_percent.default;
    const design_font_size =
        DESIGN_FONT_SIZE_PX + font_size - information_density_values.web_font_size_px.default;
    return {
        "--base-font-size-px": `${design_font_size}px`,
        "--base-line-height-unitless": `${line_height / 100}`,
    };
}
