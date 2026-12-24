// The input for one custom profile field's value, by the field's
// type, as zulip/zulip's custom_user_profile_field.hbs and
// custom_profile_fields_ui.ts (Apache-2.0). The value is the
// server's string: a date as "2026-12-01", a users field as JSON
// user ids such as "[8,9]".

import "./profile_field_input.css";

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createUniqueId} from "solid-js";

import {TextArea, text_area_formats} from "../../controls/text_area.tsx";
import {parse_choices, parse_user_ids, profile_field_types} from "../../custom_profile_fields.ts";
import type {CustomProfileField} from "../../state/types.ts";
import {SettingsUserPillInput} from "../controls/settings_user_pill_input.tsx";
import {SettingsField, SettingsSelect, SettingsTextInput} from "../settings_controls.tsx";

export function ProfileFieldInput(props: {
    field: CustomProfileField;
    value: string;
    on_change: (value: string) => void;
    disabled: boolean;
}): JSX.Element {
    const id = createUniqueId();
    return (
        <SettingsField
            class="profile-field-input"
            label={props.field.name}
            for_id={id}
            label_extra={
                <Show when={props.field.required && props.value === ""}>
                    <span class="profile-field-required-mark" aria-hidden="true">
                        *
                    </span>
                </Show>
            }
            description={props.field.hint}
        >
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
                <Match when={props.field.type === profile_field_types.long_text}>
                    <TextArea
                        formats={text_area_formats}
                        id={id}
                        value={props.value}
                        maxlength={500}
                        disabled={props.disabled}
                        on_input={props.on_change}
                    />
                </Match>
                <Match when={props.field.type === profile_field_types.select}>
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
                <Match when={props.field.type === profile_field_types.user}>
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
                <Match when={props.field.type === profile_field_types.date}>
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
                <Match when={props.field.type === profile_field_types.url}>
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
        </SettingsField>
    );
}
