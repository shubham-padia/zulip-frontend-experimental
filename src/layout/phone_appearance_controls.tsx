// The theme, font size and line spacing on the page of a phone's You
// tab, with their names and values. They load apart from the page, as
// the personal menu's AppearanceControls.

import "./phone_appearance_controls.css";

import type {JSX} from "@solidjs/web";
import * as z from "zod/mini";

import {$t} from "../i18n.ts";
import {InfoDensityButton} from "../settings/controls/info_density_control.tsx";
import type {SettingsBinding} from "../settings/controls/settings_binding.tsx";
import {create_settings_binding} from "../settings/controls/settings_binding.tsx";
import {ThemePicker} from "../settings/controls/theme_picker.tsx";
import type {InformationDensitySetting} from "../settings/user_settings_fields.ts";
import {color_scheme_codes} from "../settings/user_settings_fields.ts";

function DensityStepper(props: {
    binding: SettingsBinding;
    setting: InformationDensitySetting;
    label: string;
}): JSX.Element {
    return (
        <div class="phone-density" role="group" aria-label={props.label}>
            <InfoDensityButton
                binding={props.binding}
                setting={props.setting}
                action="decrease"
                class="phone-density-button"
            />
            <InfoDensityButton
                binding={props.binding}
                setting={props.setting}
                action="default"
                class="phone-density-default"
                shows_value
            />
            <InfoDensityButton
                binding={props.binding}
                setting={props.setting}
                action="increase"
                class="phone-density-button"
            />
        </div>
    );
}

export function PhoneAppearanceControls(): JSX.Element {
    const binding = create_settings_binding("user", "appearance");
    const color_scheme = (): number =>
        binding.value("color_scheme", z.number(), color_scheme_codes.automatic);
    return (
        <>
            <div class="phone-theme">
                <ThemePicker
                    compact
                    value={color_scheme()}
                    on_change={(code) => {
                        void binding.set("color_scheme", code);
                    }}
                />
            </div>
            <div class="phone-densities">
                <DensityStepper
                    binding={binding}
                    setting="web_font_size_px"
                    label={$t({defaultMessage: "Font size"})}
                />
                <DensityStepper
                    binding={binding}
                    setting="web_line_height_percent"
                    label={$t({defaultMessage: "Line spacing"})}
                />
            </div>
        </>
    );
}
