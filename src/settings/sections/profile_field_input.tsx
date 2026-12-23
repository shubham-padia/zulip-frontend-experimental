// The input for one custom profile field's value, by the field's
// type, as zulip/zulip's custom_user_profile_field.hbs and
// custom_profile_fields_ui.ts (Apache-2.0). The value is the
// server's string: a date as "2026-12-01", a users field as JSON
// user ids such as "[8,9]".

import "./profile_field_input.css";

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createUniqueId} from "solid-js";

import {SettingsUserPillInput} from "../controls/settings_user_pill_input.tsx";
import {SettingsSelect, SettingsTextInput, SettingsTextarea} from "../settings_controls.tsx";

import type {ProfileField} from "./profile_field_data.ts";
import {
    DATE,
    LONG_TEXT,
    SELECT,
    URL_FIELD,
    USER,
    parse_choices,
    parse_user_ids,
} from "./profile_field_data.ts";

export function ProfileFieldInput(props: {
    field: ProfileField;
    value: string;
    on_change: (value: string) => void;
    disabled: boolean;
}): JSX.Element {
    const id = createUniqueId();
    return (
        <div class="settings-field profile-field-input">
            <div class="settings-field-label-row">
                <label class="settings-field-label" for={id}>
                    {props.field.name}
                </label>
                <Show when={props.field.required && props.value === ""}>
                    <span class="profile-field-required-mark" aria-hidden="true">
                        *
                    </span>
                </Show>
            </div>
            <Show when={props.field.hint}>
                <p class="settings-field-description">{props.field.hint}</p>
            </Show>
            <Switch
                fallback={
                    <SettingsTextInput
                        id={id}
                        value={props.value}
                        maxlength={50}
                        disabled={props.disabled}
                        on_input={props.on_change}
                    />
                }
            >
                <Match when={props.field.type === LONG_TEXT}>
                    <SettingsTextarea
                        id={id}
                        value={props.value}
                        maxlength={500}
                        disabled={props.disabled}
                        on_input={props.on_change}
                    />
                </Match>
                <Match when={props.field.type === SELECT}>
                    <SettingsSelect
                        id={id}
                        value={props.value}
                        disabled={props.disabled}
                        options={[
                            {value: "", label: ""},
                            ...parse_choices(props.field.field_data).map((choice) => ({
                                value: choice.value,
                                label: choice.text,
                            })),
                        ]}
                        on_change={props.on_change}
                    />
                </Match>
                <Match when={props.field.type === USER}>
                    <SettingsUserPillInput
                        id={id}
                        user_ids={parse_user_ids(props.value)}
                        label={props.field.name}
                        disabled={props.disabled}
                        on_change={(user_ids) => {
                            props.on_change(user_ids.length === 0 ? "" : JSON.stringify(user_ids));
                        }}
                    />
                </Match>
                <Match when={props.field.type === DATE}>
                    <input
                        id={id}
                        type="date"
                        class="field-input settings-text-input"
                        value={props.value}
                        disabled={props.disabled}
                        onInput={(event) => {
                            props.on_change(event.currentTarget.value);
                        }}
                    />
                </Match>
                <Match when={props.field.type === URL_FIELD}>
                    <SettingsTextInput
                        id={id}
                        type="url"
                        value={props.value}
                        maxlength={2048}
                        disabled={props.disabled}
                        on_input={props.on_change}
                    />
                </Match>
            </Switch>
        </div>
    );
}
