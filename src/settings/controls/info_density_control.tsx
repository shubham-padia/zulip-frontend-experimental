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

import type {InfoDensityAction} from "./info_density_tooltip.ts";
import {info_density_tooltip} from "./info_density_tooltip.ts";
import type {PreferenceIconName} from "./preference_icons.tsx";
import {PreferenceIcon} from "./preference_icons.tsx";
import type {SettingsBinding} from "./settings_binding.tsx";

function action_label(setting: InformationDensitySetting, action: InfoDensityAction): string {
    if (setting === "web_font_size_px") {
        switch (action) {
            case "decrease":
                return $t({defaultMessage: "Decrease font size"});
            case "increase":
                return $t({defaultMessage: "Increase font size"});
            default:
                return $t({defaultMessage: "Set font size to default"});
        }
    }
    switch (action) {
        case "decrease":
            return $t({defaultMessage: "Decrease line spacing"});
        case "increase":
            return $t({defaultMessage: "Increase line spacing"});
        default:
            return $t({defaultMessage: "Set line spacing to default"});
    }
}

function density_value(binding: SettingsBinding, setting: InformationDensitySetting): number {
    return binding.value(setting, z.number(), information_density_values[setting].default);
}

// One of the control's buttons, which the personal menu also has.
export function InfoDensityButton(props: {
    binding: SettingsBinding;
    setting: InformationDensitySetting;
    action: InfoDensityAction;
    class: string;
    // In a menu, whose arrow keys must still work once the button has
    // nothing left to do, the button keeps the focus then.
    is_menu_item?: boolean;
}): JSX.Element {
    const value = (): number => density_value(props.binding, props.setting);
    const target = (): number =>
        props.action === "default"
            ? information_density_values[props.setting].default
            : next_information_density_value(props.setting, value(), props.action);
    // Another client may have set a value beyond the limits.
    const is_at_limit = (): boolean => {
        const limits = information_density_values[props.setting];
        switch (props.action) {
            case "increase":
                return value() >= limits.maximum;
            case "decrease":
                return value() <= limits.minimum;
            default:
                return value() === limits.default;
        }
    };
    const disabled = (): boolean => props.binding.read_only() || is_at_limit();
    const tooltip = (): ReturnType<typeof info_density_tooltip> | undefined =>
        props.binding.read_only()
            ? undefined
            : info_density_tooltip(props.setting, props.action, value());
    const icon_name = (): PreferenceIconName => {
        switch (props.action) {
            case "decrease":
                return "minus";
            case "increase":
                return "plus";
            default:
                return props.setting === "web_font_size_px" ? "type-big" : "line-height-big";
        }
    };
    return (
        <button
            type="button"
            class={props.class}
            disabled={props.is_menu_item !== true && disabled()}
            {...(props.is_menu_item === true && {
                role: "menuitem",
                tabindex: -1,
            })}
            aria-disabled={props.is_menu_item === true && disabled() ? "true" : undefined}
            aria-label={action_label(props.setting, props.action)}
            data-tooltip={tooltip()?.text}
            data-tooltip-note={tooltip()?.note}
            onClick={() => {
                if (!disabled()) {
                    void props.binding.set(props.setting, target());
                }
            }}
        >
            <PreferenceIcon name={icon_name()} class="info-density-icon" />
        </button>
    );
}

export function InfoDensityControl(props: {
    binding: SettingsBinding;
    setting: InformationDensitySetting;
}): JSX.Element {
    const value = (): number => density_value(props.binding, props.setting);
    const is_font_size = (): boolean => props.setting === "web_font_size_px";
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
            <div
                class={[
                    "info-density-buttons",
                    {"info-density-buttons-disabled": props.binding.read_only()},
                ]}
            >
                <InfoDensityButton
                    binding={props.binding}
                    setting={props.setting}
                    action="default"
                    class="info-density-button info-density-default-button"
                />
                <span class="info-density-value">
                    {is_font_size() ? String(value()) : line_height_display_value(value())}
                </span>
                <InfoDensityButton
                    binding={props.binding}
                    setting={props.setting}
                    action="decrease"
                    class="info-density-button"
                />
                <InfoDensityButton
                    binding={props.binding}
                    setting={props.setting}
                    action="increase"
                    class="info-density-button"
                />
            </div>
        </div>
    );
}
