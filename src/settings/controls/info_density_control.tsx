// The font size and line spacing controls: a button that sets the
// default, the value, and − and + buttons, as zulip/zulip's
// info_density_control_button_group.hbs (Apache-2.0).

import "./info_density_control.css";

import type {JSX} from "@solidjs/web";
import * as z from "zod/mini";

import {$t} from "../../i18n.ts";
import type {InformationDensitySetting} from "../user_settings_fields.ts";
import {
    information_density_values,
    line_height_display_value,
    next_information_density_value,
} from "../user_settings_fields.ts";

import {PreferenceIcon} from "./preference_icons.tsx";
import type {SettingsBinding} from "./settings_binding.tsx";

export function InfoDensityControl(props: {
    binding: SettingsBinding;
    setting: InformationDensitySetting;
}): JSX.Element {
    const values = (): (typeof information_density_values)[InformationDensitySetting] =>
        information_density_values[props.setting];
    const value = (): number => props.binding.value(props.setting, z.number(), values().default);
    const is_font_size = (): boolean => props.setting === "web_font_size_px";
    const disabled = (): boolean => props.binding.read_only();
    const set = (new_value: number): void => {
        void props.binding.set(props.setting, new_value);
    };
    return (
        <div class="info-density-control">
            <div class="info-density-title">
                <span class="settings-field-label">
                    {is_font_size()
                        ? $t({defaultMessage: "Font size"})
                        : $t({defaultMessage: "Line spacing"})}
                </span>
                {props.binding.reset_button([props.setting])}
            </div>
            <div class={["info-density-buttons", {"info-density-buttons-disabled": disabled()}]}>
                <button
                    type="button"
                    class="info-density-button info-density-default-button"
                    disabled={disabled() || value() === values().default}
                    aria-label={
                        is_font_size()
                            ? $t({defaultMessage: "Set font size to default"})
                            : $t({defaultMessage: "Set line spacing to default"})
                    }
                    onClick={() => {
                        set(values().default);
                    }}
                >
                    <PreferenceIcon
                        name={is_font_size() ? "type-big" : "line-height-big"}
                        class="info-density-icon"
                    />
                </button>
                <span class="info-density-value">
                    {is_font_size() ? String(value()) : line_height_display_value(value())}
                </span>
                <button
                    type="button"
                    class="info-density-button"
                    disabled={disabled() || value() <= values().minimum}
                    aria-label={
                        is_font_size()
                            ? $t({defaultMessage: "Decrease font size"})
                            : $t({defaultMessage: "Decrease line spacing"})
                    }
                    onClick={() => {
                        set(next_information_density_value(props.setting, value(), "decrease"));
                    }}
                >
                    <PreferenceIcon name="minus" class="info-density-icon" />
                </button>
                <button
                    type="button"
                    class="info-density-button"
                    disabled={disabled() || value() >= values().maximum}
                    aria-label={
                        is_font_size()
                            ? $t({defaultMessage: "Increase font size"})
                            : $t({defaultMessage: "Increase line spacing"})
                    }
                    onClick={() => {
                        set(next_information_density_value(props.setting, value(), "increase"));
                    }}
                >
                    <PreferenceIcon name="plus" class="info-density-icon" />
                </button>
            </div>
        </div>
    );
}
