// The input for one custom profile field's value, by the field's
// type, as zulip/zulip's custom_user_profile_field.hbs and
// custom_profile_fields_ui.ts (Apache-2.0). The value is the
// server's string: a date as "2026-12-01", a users field as JSON
// user ids such as "[8,9]".

import "./profile_field_input.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createUniqueId} from "solid-js";

import {$t} from "../../i18n.ts";
import {CloseIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsUserPill} from "../controls/settings_user_pill.tsx";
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

function UsersFieldInput(props: {
    id: string;
    value: string;
    on_change: (value: string) => void;
    disabled: boolean;
}): JSX.Element {
    const {state} = use_app();
    const selected = createMemo(() => parse_user_ids(props.value));
    const candidates = createMemo(() =>
        Object.values(state.users)
            .filter((user) => user.is_active && !user.is_bot && !selected().includes(user.user_id))
            .toSorted((a, b) => a.full_name.localeCompare(b.full_name)),
    );
    const set_ids = (ids: number[]): void => {
        props.on_change(ids.length === 0 ? "" : JSON.stringify(ids));
    };
    return (
        <div class="profile-field-users">
            <Show when={selected().length > 0}>
                <ul class="profile-field-users-list">
                    <For each={selected()}>
                        {(user_id) => (
                            <li class="profile-field-users-item">
                                <SettingsUserPill user_id={user_id} />
                                <Show when={!props.disabled}>
                                    <SettingsIconButton
                                        icon={CloseIcon}
                                        label={$t({defaultMessage: "Remove"})}
                                        on_click={() => {
                                            set_ids(selected().filter((id) => id !== user_id));
                                        }}
                                    />
                                </Show>
                            </li>
                        )}
                    </For>
                </ul>
            </Show>
            <Show when={!props.disabled}>
                <SettingsSelect
                    id={props.id}
                    value=""
                    options={[
                        {value: "", label: $t({defaultMessage: "Add a user…"})},
                        ...candidates().map((user) => ({
                            value: String(user.user_id),
                            label: user.full_name,
                        })),
                    ]}
                    on_change={(value) => {
                        if (value !== "") {
                            set_ids([...selected(), Number(value)]);
                        }
                    }}
                />
            </Show>
        </div>
    );
}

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
                    <UsersFieldInput
                        id={id}
                        value={props.value}
                        disabled={props.disabled}
                        on_change={props.on_change}
                    />
                </Match>
                <Match when={props.field.type === DATE}>
                    <input
                        id={id}
                        type="date"
                        class="settings-text-input"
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
