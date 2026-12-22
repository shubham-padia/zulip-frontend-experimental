// The tooltips of the font size and line spacing buttons, as
// zulip/zulip's information_density.ts (Apache-2.0): what a button
// changes the value to, or why it does nothing.

import {$t} from "../../i18n.ts";
import type {InformationDensitySetting} from "../user_settings_fields.ts";
import {
    information_density_values,
    line_height_display_value,
    next_information_density_value,
} from "../user_settings_fields.ts";

export type InfoDensityAction = "default" | "decrease" | "increase";

type InfoDensityTooltip = {
    text: string;
    // The second line.
    note?: string;
};

function font_size_tooltip(action: InfoDensityAction, value: number): InfoDensityTooltip {
    const setting = "web_font_size_px";
    const {default: default_value, minimum, maximum} = information_density_values[setting];
    if (action === "default") {
        if (value === default_value) {
            return {
                text: $t(
                    {defaultMessage: "Already at default font size ({default_value})"},
                    {default_value},
                ),
            };
        }
        return {
            text: $t(
                {defaultMessage: "Reset to default font size ({default_value})"},
                {default_value},
            ),
            note: $t(
                {defaultMessage: "Current font size: {current_value}"},
                {current_value: value},
            ),
        };
    }
    if (action === "increase" && value >= maximum) {
        return {
            text:
                value === maximum
                    ? $t(
                          {defaultMessage: "Already at maximum font size ({maximum_value})"},
                          {maximum_value: maximum},
                      )
                    : $t(
                          {
                              defaultMessage:
                                  "Already above recommended maximum font size ({maximum_value})",
                          },
                          {maximum_value: maximum},
                      ),
        };
    }
    if (action === "decrease" && value <= minimum) {
        return {
            text:
                value === minimum
                    ? $t(
                          {defaultMessage: "Already at minimum font size ({minimum_value})"},
                          {minimum_value: minimum},
                      )
                    : $t(
                          {
                              defaultMessage:
                                  "Already below recommended minimum font size ({minimum_value})",
                          },
                          {minimum_value: minimum},
                      ),
        };
    }
    return {
        text: $t(
            {defaultMessage: "Change to font size {new_value}"},
            {new_value: next_information_density_value(setting, value, action)},
        ),
    };
}

function line_spacing_tooltip(action: InfoDensityAction, value: number): InfoDensityTooltip {
    const setting = "web_line_height_percent";
    const {default: default_value, minimum, maximum} = information_density_values[setting];
    if (action === "default") {
        if (value === default_value) {
            return {text: $t({defaultMessage: "Already at default line spacing"})};
        }
        return {
            text: $t({defaultMessage: "Reset to default line spacing"}),
            note: $t(
                {defaultMessage: "Current line spacing: {current_value_string}"},
                {current_value_string: line_height_display_value(value)},
            ),
        };
    }
    if (action === "increase" && value >= maximum) {
        return {
            text:
                value === maximum
                    ? $t({defaultMessage: "Already at maximum line spacing"})
                    : $t({defaultMessage: "Already above recommended maximum line spacing"}),
        };
    }
    if (action === "decrease" && value <= minimum) {
        return {
            text:
                value === minimum
                    ? $t({defaultMessage: "Already at minimum line spacing"})
                    : $t({defaultMessage: "Already below recommended minimum line spacing"}),
        };
    }
    const new_value = next_information_density_value(setting, value, action);
    if (new_value === default_value) {
        return {text: $t({defaultMessage: "Change to default line spacing"})};
    }
    return {
        text: $t(
            {defaultMessage: "Change to {new_value_string} line spacing"},
            {new_value_string: line_height_display_value(new_value)},
        ),
    };
}

export function info_density_tooltip(
    setting: InformationDensitySetting,
    action: InfoDensityAction,
    value: number,
): InfoDensityTooltip {
    return setting === "web_font_size_px"
        ? font_size_tooltip(action, value)
        : line_spacing_tooltip(action, value);
}
