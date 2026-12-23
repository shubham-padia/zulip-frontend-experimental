// The theme, font size and line spacing in the personal menu, as
// zulip/zulip's navbar_personal_menu_popover.hbs (Apache-2.0). They
// load apart from the menu, with the settings they share code with.

import "./appearance_controls.css";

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

function DensityButtons(props: {
    binding: SettingsBinding;
    setting: InformationDensitySetting;
    label: string;
}): JSX.Element {
    return (
        <div class="appearance-control-group" role="group" aria-label={props.label}>
            <For each={["decrease", "default", "increase"] as const}>
                {(action) => (
                    <InfoDensityButton
                        binding={props.binding}
                        setting={props.setting}
                        action={action}
                        class="navbar-menu-control appearance-control"
                        is_menu_item={true}
                    />
                )}
            </For>
        </div>
    );
}

export function AppearanceControls(): JSX.Element {
    const binding = create_settings_binding("user", "appearance");
    const color_scheme = (): number =>
        binding.value("color_scheme", z.number(), color_scheme_codes.automatic);

    return (
        <div class="appearance-controls" role="none">
            <div
                class="appearance-control-group"
                role="group"
                aria-label={$t({defaultMessage: "App theme"})}
            >
                <For each={theme_options()}>
                    {(option) => (
                        <button
                            type="button"
                            class={[
                                "navbar-menu-control",
                                "appearance-control",
                                {
                                    "appearance-control-selected": option.code === color_scheme(),
                                },
                            ]}
                            role="menuitemradio"
                            tabindex={-1}
                            aria-checked={option.code === color_scheme() ? "true" : "false"}
                            aria-label={option.label}
                            data-tooltip={option.label}
                            data-tooltip-note={option.note}
                            onClick={() => {
                                void binding.set("color_scheme", option.code);
                            }}
                        >
                            <PreferenceIcon name={option.icon_name} class="info-density-icon" />
                        </button>
                    )}
                </For>
            </div>
            <div class="appearance-density" role="none">
                <DensityButtons
                    binding={binding}
                    setting="web_font_size_px"
                    label={$t({defaultMessage: "Font size"})}
                />
                <DensityButtons
                    binding={binding}
                    setting="web_line_height_percent"
                    label={$t({defaultMessage: "Line spacing"})}
                />
            </div>
        </div>
    );
}
