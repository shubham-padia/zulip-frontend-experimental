// The theme, font size and line spacing on the page of a phone's You
// tab, with their names and values. They load apart from the page, as
// the personal menu's AppearanceControls.

import "./phone_appearance_controls.css";

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";
import * as z from "zod/mini";

import {$t} from "../i18n.ts";
import {InfoDensityButton} from "../settings/controls/info_density_control.tsx";
import {PreferenceIcon} from "../settings/controls/preference_icons.tsx";
import type {SettingsBinding} from "../settings/controls/settings_binding.tsx";
import {create_settings_binding} from "../settings/controls/settings_binding.tsx";
import {theme_options} from "../settings/controls/theme_options.ts";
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
            <div
                class="segmented-tabs phone-theme"
                role="group"
                aria-label={$t({defaultMessage: "App theme"})}
            >
                <For each={theme_options()}>
                    {(option) => (
                        <button
                            type="button"
                            class={[
                                "segmented-tab phone-theme-option",
                                {
                                    "phone-theme-option-selected": option.code === color_scheme(),
                                },
                            ]}
                            aria-pressed={option.code === color_scheme() ? "true" : "false"}
                            onClick={() => {
                                void binding.set("color_scheme", option.code);
                            }}
                        >
                            <PreferenceIcon name={option.icon_name} class="phone-theme-icon" />
                            {option.short_label}
                        </button>
                    )}
                </For>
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
