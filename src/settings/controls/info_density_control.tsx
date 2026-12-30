// The font size and line spacing controls: − and + with the value
// between them, a button that sets the default, as zulip/zulip's
// info_density_control_button_group.hbs (Apache-2.0).

import "./info_density_control.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";
import * as z from "zod/mini";

import {$t} from "../../i18n.ts";
import {SettingsField} from "../settings_controls.tsx";
import type {InformationDensitySetting} from "../user_settings_fields.ts";
import {information_density_values, line_height_display_value} from "../user_settings_fields.ts";

import type {InfoDensityAction, InfoDensityTooltip} from "./info_density_tooltip.ts";
import {info_density_target, info_density_tooltip} from "./info_density_tooltip.ts";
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

function display_value(setting: InformationDensitySetting, value: number): string {
    return setting === "web_font_size_px" ? String(value) : line_height_display_value(value);
}

// One of the control's buttons, which the personal menu also has.
export function InfoDensityButton(props: {
    binding: SettingsBinding;
    setting: InformationDensitySetting;
    action: InfoDensityAction;
    class: JSX.ClassValue;
    is_menu_item?: boolean;
    // Whether the value follows the icon.
    shows_value?: boolean;
}): JSX.Element {
    const value = (): number => density_value(props.binding, props.setting);
    const shown_value = (): string => display_value(props.setting, value());
    const target = (): number => info_density_target(props.setting, value(), props.action);
    const has_nothing_to_do = (): boolean => target() === value();
    const tooltip = (): InfoDensityTooltip | undefined =>
        props.binding.read_only()
            ? undefined
            : info_density_tooltip(props.setting, value(), props.action);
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
            {...(props.is_menu_item === true && {role: "menuitem", tabindex: -1})}
            disabled={props.binding.read_only()}
            // One with nothing left to do still tells why in its
            // tooltip, and keeps the focus, which a menu's arrow keys
            // need.
            aria-disabled={has_nothing_to_do() ? "true" : undefined}
            data-tooltip={tooltip()?.text}
            data-tooltip-note={tooltip()?.note}
            aria-label={action_label(props.setting, props.action)}
            aria-description={props.shows_value === true ? shown_value() : undefined}
            onClick={() => {
                if (!has_nothing_to_do()) {
                    void props.binding.set(props.setting, target());
                }
            }}
        >
            <PreferenceIcon name={icon_name()} class="info-density-icon" />
            <Show when={props.shows_value}>
                {/* Else the sign would follow the number in a language
                    written from right to left. */}
                <span class="info-density-value" dir="ltr">
                    {shown_value()}
                </span>
            </Show>
        </button>
    );
}

export function InfoDensityControl(props: {
    binding: SettingsBinding;
    setting: InformationDensitySetting;
}): JSX.Element {
    const is_font_size = (): boolean => props.setting === "web_font_size_px";
    return (
        <SettingsField
            label={
                is_font_size()
                    ? $t({defaultMessage: "Font size"})
                    : $t({defaultMessage: "Line spacing"})
            }
            label_extra={props.binding.reset_button([props.setting])}
        >
            <div
                class={[
                    "info-density-buttons",
                    {"info-density-buttons-disabled": props.binding.read_only()},
                ]}
            >
                <InfoDensityButton
                    binding={props.binding}
                    setting={props.setting}
                    action="decrease"
                    class="info-density-button"
                />
                <InfoDensityButton
                    binding={props.binding}
                    setting={props.setting}
                    action="default"
                    class="info-density-button info-density-default-button"
                    shows_value
                />
                <InfoDensityButton
                    binding={props.binding}
                    setting={props.setting}
                    action="increase"
                    class="info-density-button"
                />
            </div>
        </SettingsField>
    );
}
