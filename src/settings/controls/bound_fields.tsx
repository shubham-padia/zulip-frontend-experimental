// Fields of the preferences and notifications forms, bound to one
// setting through a SettingsBinding, so that the same field serves the
// current user's settings and the organization's defaults.

import type {JSX} from "@solidjs/web";
import {createUniqueId} from "solid-js";
import * as z from "zod/mini";

import {SettingsCheckbox, SettingsField, SettingsSelect} from "../settings_controls.tsx";
import type {SettingOption} from "../user_settings_fields.ts";
import {option_for_select_value} from "../user_settings_fields.ts";

import type {SettingsBinding} from "./settings_binding.tsx";

export function BoundCheckbox(props: {
    binding: SettingsBinding;
    name: string;
    label: JSX.Element;
    help_url?: string;
    disabled?: boolean;
    disabled_reason?: string;
    // false for a setting without "Reset users to default".
    reset?: false;
}): JSX.Element {
    return (
        <SettingsCheckbox
            label={props.label}
            checked={props.binding.value(props.name, z.boolean(), false)}
            disabled={props.binding.read_only() || props.disabled === true}
            disabled_reason={props.disabled === true ? props.disabled_reason : undefined}
            {...(props.help_url !== undefined && {help_url: props.help_url})}
            label_extra={
                props.reset === false ? undefined : props.binding.reset_button([props.name])
            }
            saves_at_once={props.binding.source === "user"}
            on_change={(checked) => {
                void props.binding.set(props.name, checked);
            }}
        />
    );
}

export function BoundSelect(props: {
    binding: SettingsBinding;
    name: string;
    label: string;
    options: readonly SettingOption[];
    help_url?: string;
    disabled?: boolean;
    // false for a setting without "Reset users to default".
    reset?: false;
    class?: string;
    // Beside the select, such as the notification sound's play button.
    children?: JSX.Element;
}): JSX.Element {
    const id = createUniqueId();
    const value = (): string =>
        String(
            props.binding.value(
                props.name,
                z.union([z.string(), z.number(), z.boolean()]),
                props.options[0]?.value ?? "",
            ),
        );
    return (
        <SettingsField
            label={props.label}
            for_id={id}
            {...(props.help_url !== undefined && {help_url: props.help_url})}
            {...(props.class !== undefined && {class: props.class})}
            label_extra={
                props.reset === false ? undefined : props.binding.reset_button([props.name])
            }
        >
            <div class="settings-select-row">
                <SettingsSelect
                    id={id}
                    value={value()}
                    options={props.options.map((option) => ({
                        value: String(option.value),
                        label: option.label,
                    }))}
                    disabled={props.binding.read_only() || props.disabled === true}
                    on_change={(select_value) => {
                        const option = option_for_select_value(props.options, select_value);
                        if (option !== undefined) {
                            void props.binding.set(props.name, option.value);
                        }
                    }}
                />
                {props.children}
            </div>
        </SettingsField>
    );
}
