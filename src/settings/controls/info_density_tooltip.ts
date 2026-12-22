// What the font size and line spacing buttons do now, as zulip/zulip's
// information_density.get_tooltip_context_for_info_density_buttons
// (Apache-2.0).

import {$t} from "../../i18n.ts";
import type {InformationDensitySetting} from "../user_settings_fields.ts";
import {
    information_density_values,
    line_height_display_value,
    next_information_density_value,
} from "../user_settings_fields.ts";

export type InfoDensityAction = "default" | "decrease" | "increase";

// The tooltip's text, with a second line for the value a reset would
// replace.
export type InfoDensityTooltip = {text: string; note?: string};

export function info_density_target(
    setting: InformationDensitySetting,
    current_value: number,
    action: InfoDensityAction,
): number {
    return action === "default"
        ? information_density_values[setting].default
        : next_information_density_value(setting, current_value, action);
}

function font_size_tooltip(current_value: number, action: InfoDensityAction): InfoDensityTooltip {
    const {
        default: default_value,
        minimum: minimum_value,
        maximum: maximum_value,
    } = information_density_values.web_font_size_px;
    if (action === "default") {
        return current_value === default_value
            ? {
                  text: $t(
                      {defaultMessage: "Already at default font size ({default_value})"},
                      {default_value},
                  ),
              }
            : {
                  text: $t(
                      {defaultMessage: "Reset to default font size ({default_value})"},
                      {default_value},
                  ),
                  note: $t({defaultMessage: "Current font size: {current_value}"}, {current_value}),
              };
    }
    const new_value = info_density_target("web_font_size_px", current_value, action);
    if (new_value !== current_value) {
        return {text: $t({defaultMessage: "Change to font size {new_value}"}, {new_value})};
    }
    if (action === "increase") {
        return {
            text:
                current_value === maximum_value
                    ? $t(
                          {defaultMessage: "Already at maximum font size ({maximum_value})"},
                          {maximum_value},
                      )
                    : $t(
                          {
                              defaultMessage:
                                  "Already above recommended maximum font size ({maximum_value})",
                          },
                          {maximum_value},
                      ),
        };
    }
    return {
        text:
            current_value === minimum_value
                ? $t(
                      {defaultMessage: "Already at minimum font size ({minimum_value})"},
                      {minimum_value},
                  )
                : $t(
                      {
                          defaultMessage:
                              "Already below recommended minimum font size ({minimum_value})",
                      },
                      {minimum_value},
                  ),
    };
}

function line_spacing_tooltip(
    current_value: number,
    action: InfoDensityAction,
): InfoDensityTooltip {
    const {
        default: default_value,
        minimum,
        maximum,
    } = information_density_values.web_line_height_percent;
    if (action === "default") {
        return current_value === default_value
            ? {text: $t({defaultMessage: "Already at default line spacing"})}
            : {
                  text: $t({defaultMessage: "Reset to default line spacing"}),
                  note: $t(
                      {defaultMessage: "Current line spacing: {current_value_string}"},
                      {current_value_string: line_height_display_value(current_value)},
                  ),
              };
    }
    const new_value = info_density_target("web_line_height_percent", current_value, action);
    if (new_value !== current_value) {
        return {
            text:
                new_value === default_value
                    ? $t({defaultMessage: "Change to default line spacing"})
                    : $t(
                          {defaultMessage: "Change to {new_value_string} line spacing"},
                          {new_value_string: line_height_display_value(new_value)},
                      ),
        };
    }
    if (action === "increase") {
        return {
            text:
                current_value === maximum
                    ? $t({defaultMessage: "Already at maximum line spacing"})
                    : $t({defaultMessage: "Already above recommended maximum line spacing"}),
        };
    }
    return {
        text:
            current_value === minimum
                ? $t({defaultMessage: "Already at minimum line spacing"})
                : $t({defaultMessage: "Already below recommended minimum line spacing"}),
    };
}

export function info_density_tooltip(
    setting: InformationDensitySetting,
    current_value: number,
    action: InfoDensityAction,
): InfoDensityTooltip {
    return setting === "web_font_size_px"
        ? font_size_tooltip(current_value, action)
        : line_spacing_tooltip(current_value, action);
}
