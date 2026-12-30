// The ready-made looks of the appearance controls: a font size with
// the line spacing that suits it.

import {$t} from "../i18n.ts";
import {information_density_values} from "../settings/user_settings_fields.ts";

export type AppearanceLook = {
    id: "compact" | "balanced" | "relaxed";
    label: string;
    note: string;
    settings: {web_font_size_px: number; web_line_height_percent: number};
};

export function appearance_looks(): AppearanceLook[] {
    return [
        {
            id: "compact",
            label: $t({defaultMessage: "Compact"}),
            note: $t({defaultMessage: "More on the screen"}),
            // The values of Zulip's earlier dense mode.
            settings: {web_font_size_px: 14, web_line_height_percent: 122},
        },
        {
            id: "balanced",
            label: $t({defaultMessage: "Balanced"}),
            note: $t({defaultMessage: "For most people"}),
            settings: {
                web_font_size_px: information_density_values.web_font_size_px.default,
                web_line_height_percent: information_density_values.web_line_height_percent.default,
            },
        },
        {
            id: "relaxed",
            label: $t({defaultMessage: "Relaxed"}),
            note: $t({defaultMessage: "Larger, with more air"}),
            settings: {web_font_size_px: 18, web_line_height_percent: 158},
        },
    ];
}

// The look that the settings come to, if they are those of one.
export function current_look(settings: AppearanceLook["settings"]): AppearanceLook | undefined {
    return appearance_looks().find(
        (look) =>
            look.settings.web_font_size_px === settings.web_font_size_px &&
            look.settings.web_line_height_percent === settings.web_line_height_percent,
    );
}
