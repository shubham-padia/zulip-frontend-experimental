// The options of a "List of options" profile field, as zulip/zulip's
// profile_field_choice.hbs (Apache-2.0): a row each, with an empty one
// at the end to type the next in.

import "./profile_field_form.css";

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {RowMoveHandle} from "../../controls/row_move_handle.tsx";
import {create_moved_handle_focus} from "../../controls/row_reorder.tsx";
import {$t} from "../../i18n.ts";
import {EditIcon, TrashIcon} from "../../icons.tsx";
import {strcmp} from "../../util.ts";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsButton, SettingsTextInput} from "../settings_controls.tsx";

import type {FieldChoice} from "./profile_field_data.ts";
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

export function move_item<T>(items: readonly T[], from: number, to: number): T[] {
    const result = [...items];
    const [item] = result.splice(from, 1);
    if (item !== undefined) {
        result.splice(Math.max(0, Math.min(to, result.length)), 0, item);
    }
    return result;
}

function ChoicesEditor(props: {
    choices: readonly EditorChoice[];
    on_change: (choices: EditorChoice[]) => void;
}): JSX.Element {
    let dragged: number | undefined;
    const keep_focus = create_moved_handle_focus(() => props.choices.map((choice) => choice.value));
    const update = (index: number, changes: Partial<EditorChoice>): void => {
        props.on_change(
            with_empty_row(
                props.choices.map((choice, i) => (i === index ? {...choice, ...changes} : choice)),
            ),
        );
    };
    const move = (from: number, to: number): void => {
        // The empty row stays last.
        const last_filled = props.choices.length - 2;
        if (to < 0 || to > last_filled || from > last_filled) {
            return;
        }
        props.on_change(with_empty_row(move_item(props.choices, from, to)));
    };
    return (
        <div class="profile-field-choices">
            <For each={props.choices} keyed={(choice) => choice.value}>
                {(choice, index) => {
                    const is_empty_row = (): boolean => index() === props.choices.length - 1;
                    return (
                        <div
                            class="profile-field-choice"
                            draggable={is_empty_row() ? "false" : "true"}
                            onDragStart={() => {
                                dragged = index();
                            }}
                            onDragOver={(event) => {
                                event.preventDefault();
                            }}
                            onDrop={(event) => {
                                event.preventDefault();
                                if (dragged !== undefined) {
                                    move(dragged, index());
                                }
                                dragged = undefined;
                            }}
                        >
                            <RowMoveHandle
                                class={[
                                    "profile-field-move-handle",
                                    {"profile-field-move-handle-hidden": is_empty_row()},
                                ]}
                                label={$t({defaultMessage: "Move choice"})}
                                tabindex={is_empty_row() ? -1 : 0}
                                on_move={(step, handle) => {
                                    keep_focus(handle);
                                    move(index(), index() + step);
                                }}
                            />
                            <SettingsTextInput
                                value={choice().text}
                                placeholder={$t({defaultMessage: "New option"})}
                                label={$t({defaultMessage: "Choice"})}
                                disabled={choice().existing && !choice().unlocked}
                                on_input={(text) => {
                                    update(index(), {text});
                                }}
                            />
                            <Show when={choice().existing && !choice().unlocked}>
                                <SettingsIconButton
                                    icon={EditIcon}
                                    label={$t({defaultMessage: "Edit choice"})}
                                    tooltip={$t({
                                        defaultMessage:
                                            "Making changes to this choice will modify the profiles of the users who've selected it.",
                                    })}
                                    on_click={() => {
                                        update(index(), {unlocked: true});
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
                                                props.choices.filter((_, i) => i !== index()),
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
                    const filled = props.choices.filter((choice) => choice.text !== "");
                    props.on_change(
                        with_empty_row(filled.toSorted((a, b) => strcmp(a.text, b.text))),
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
