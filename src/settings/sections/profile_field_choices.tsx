// The options of a "List of options" profile field, as zulip/zulip's
// profile_field_choice.hbs (Apache-2.0): a row each, with an empty one
// at the end to type the next in.

import "./profile_field_form.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {create_row_reorder} from "../../controls/row_reorder.tsx";
import type {FieldChoice} from "../../custom_profile_fields.ts";
import {$t} from "../../i18n.ts";
import {EditLineIcon, TrashIcon} from "../../icons.tsx";
import {strcmp} from "../../util.ts";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsButton, SettingsTextInput} from "../settings_controls.tsx";

import {new_choice_value} from "./profile_field_data.ts";

// A choice in the editor. An existing choice is locked until its edit
// button is pressed, since changing it changes the profiles of the
// users who chose it.
export type EditorChoice = FieldChoice & {existing: boolean; unlocked: boolean};

// The choices without the trailing empty row, which is where a new
// choice is typed.
export function with_empty_row(choices: readonly EditorChoice[]): EditorChoice[] {
    const last = choices.at(-1);
    if (last !== undefined && last.text === "" && !last.existing) {
        return [...choices];
    }
    return [
        ...choices,
        {value: new_choice_value(choices), text: "", existing: false, unlocked: true},
    ];
}

function ChoicesEditor(props: {
    choices: readonly EditorChoice[];
    on_change: (choices: EditorChoice[]) => void;
}): JSX.Element {
    // The empty row stays last.
    const filled = (): readonly EditorChoice[] => props.choices.slice(0, -1);
    const reorder = create_row_reorder({
        ids: () => filled().map((choice) => choice.value),
        on_reorder(values) {
            props.on_change(with_empty_row(choices_in_order(values)));
            return true;
        },
    });
    const choices_in_order = (values: readonly string[]): EditorChoice[] =>
        values.flatMap((value) => props.choices.find((choice) => choice.value === value) ?? []);
    const rows = createMemo(() => [
        ...choices_in_order(reorder.order()),
        ...props.choices.slice(-1),
    ]);
    const update = (value: string, changes: Partial<EditorChoice>): void => {
        props.on_change(
            with_empty_row(
                props.choices.map((choice) =>
                    choice.value === value ? {...choice, ...changes} : choice,
                ),
            ),
        );
    };
    return (
        <div class="profile-field-choices">
            <For each={rows()} keyed={(choice) => choice.value}>
                {(choice, index) => {
                    const is_empty_row = (): boolean => index() === rows().length - 1;
                    return (
                        <div
                            class="profile-field-choice"
                            {...(is_empty_row()
                                ? {}
                                : {
                                      ...reorder.row_props(choice().value),
                                      ...reorder.drag_props(choice().value),
                                  })}
                        >
                            <reorder.Handle
                                id={choice().value}
                                label={$t({defaultMessage: "Move choice"})}
                            />
                            <SettingsTextInput
                                value={choice().text}
                                placeholder={$t({defaultMessage: "New option"})}
                                label={$t({defaultMessage: "Choice"})}
                                disabled={choice().existing && !choice().unlocked}
                                on_input={(text) => {
                                    update(choice().value, {text});
                                }}
                            />
                            <Show when={choice().existing && !choice().unlocked}>
                                <SettingsIconButton
                                    icon={EditLineIcon}
                                    label={$t({defaultMessage: "Edit choice"})}
                                    tooltip={$t({
                                        defaultMessage:
                                            "Making changes to this choice will modify the profiles of the users who've selected it.",
                                    })}
                                    on_click={() => {
                                        update(choice().value, {unlocked: true});
                                    }}
                                />
                            </Show>
                            <Show when={!is_empty_row()}>
                                <SettingsIconButton
                                    icon={TrashIcon}
                                    intent="danger"
                                    label={$t({defaultMessage: "Delete"})}
                                    on_click={() => {
                                        props.on_change(
                                            with_empty_row(
                                                props.choices.filter(
                                                    (other) => other.value !== choice().value,
                                                ),
                                            ),
                                        );
                                    }}
                                />
                            </Show>
                        </div>
                    );
                }}
            </For>
            <SettingsButton
                variant="neutral"
                size="compact"
                on_click={() => {
                    const named = props.choices.filter((choice) => choice.text !== "");
                    props.on_change(
                        with_empty_row(named.toSorted((a, b) => strcmp(a.text, b.text))),
                    );
                }}
            >
                {$t({defaultMessage: "Alphabetize choices"})}
            </SettingsButton>
        </div>
    );
}

export function ChoicesField(props: {
    choices: EditorChoice[];
    on_change: (choices: EditorChoice[]) => void;
}): JSX.Element {
    return (
        <div class="settings-field">
            <span class="settings-field-label">{$t({defaultMessage: "Field choices"})}</span>
            <ChoicesEditor choices={props.choices} on_change={props.on_change} />
        </div>
    );
}
