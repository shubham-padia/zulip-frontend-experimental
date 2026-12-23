// The dialogs that add and edit a custom profile field, as
// zulip/zulip's web/src/settings_profile_fields.ts with its
// add_new_custom_profile_field_form.hbs,
// edit_custom_profile_field_form.hbs and profile_field_choice.hbs
// templates (Apache-2.0).

import "./profile_field_form.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId} from "solid-js";

import {UserError} from "../../api/error_text.ts";
import {create_form_value} from "../../forms/form_value.ts";
import {$t} from "../../i18n.ts";
import {EditIcon, GripIcon, TrashIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import {$t_jsx, bold} from "../../t_jsx.tsx";
import type {ProfileFieldParams} from "../api/organization.ts";
import {create_profile_field, update_profile_field} from "../api/organization.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {
    SettingsButton,
    SettingsCheckbox,
    SettingsField,
    SettingsSelect,
    SettingsTextInput,
} from "../settings_controls.tsx";

import {read_user_details} from "./people_data.ts";
import type {FieldChoice, ProfileField} from "./profile_field_data.ts";
import {
    EXTERNAL_ACCOUNT,
    MAX_DISPLAY_IN_PROFILE_SUMMARY_FIELDS,
    PRONOUNS,
    SELECT,
    SHORT_TEXT,
    can_display_in_profile_summary,
    can_use_for_user_matching,
    choices_field_data,
    new_choice_value,
    parse_choices,
    parse_external_account,
    pronouns_defaults,
    read_external_account_types,
    read_field_types,
    read_profile_fields,
    summary_full_reason,
} from "./profile_field_data.ts";

const MAX_NAME_LENGTH = 40;
const MAX_HINT_LENGTH = 80;
const CUSTOM_SUBTYPE = "custom";
// Accounts whose names say nothing about who has them.
const subtypes_not_for_matching = new Set(["atlassian", "mastodon"]);

// A choice in the editor. An existing choice is locked until its edit
// button is pressed, since changing it changes the profiles of the
// users who chose it.
type EditorChoice = FieldChoice & {existing: boolean; unlocked: boolean};

// The choices without the trailing empty row, which is where a new
// choice is typed.
function with_empty_row(choices: readonly EditorChoice[]): EditorChoice[] {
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
            <For each={props.choices}>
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
                            <button
                                type="button"
                                class={[
                                    "profile-field-move-handle",
                                    {"profile-field-move-handle-hidden": is_empty_row()},
                                ]}
                                aria-label={$t({defaultMessage: "Move choice"})}
                                tabindex={is_empty_row() ? -1 : 0}
                                onKeyDown={(event) => {
                                    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                                        event.preventDefault();
                                        move(index(), index() + (event.key === "ArrowUp" ? -1 : 1));
                                    }
                                }}
                            >
                                <GripIcon class="settings-icon-button-icon" />
                            </button>
                            <SettingsTextInput
                                value={choice.text}
                                placeholder={$t({defaultMessage: "New option"})}
                                label={$t({defaultMessage: "Choice"})}
                                disabled={choice.existing && !choice.unlocked}
                                on_input={(text) => {
                                    update(index(), {text});
                                }}
                            />
                            <Show when={choice.existing && !choice.unlocked}>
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
                        with_empty_row(filled.toSorted((a, b) => a.text.localeCompare(b.text))),
                    );
                }}
            >
                {$t({defaultMessage: "Alphabetize choices"})}
            </SettingsButton>
        </div>
    );
}

// The checkboxes at the end of both forms.
function FieldFlags(props: {
    type: number;
    display: boolean;
    display_disabled: boolean;
    required: boolean;
    editable_by_user: boolean;
    use_for_user_matching: boolean;
    on_display: (value: boolean) => void;
    on_required: (value: boolean) => void;
    on_editable: (value: boolean) => void;
    on_matching: (value: boolean) => void;
}): JSX.Element {
    return (
        <div class="profile-field-flags">
            <Show when={can_display_in_profile_summary(props.type)}>
                <SettingsCheckbox
                    label={$t({defaultMessage: "Display on user card"})}
                    checked={props.display}
                    disabled={props.display_disabled}
                    disabled_reason={summary_full_reason()}
                    on_change={props.on_display}
                />
            </Show>
            <SettingsCheckbox
                label={$t({defaultMessage: "Required field"})}
                checked={props.required}
                on_change={props.on_required}
            />
            <SettingsCheckbox
                label={$t({defaultMessage: "Users can edit this field for their own account"})}
                checked={props.editable_by_user}
                on_change={props.on_editable}
            />
            <Show when={can_use_for_user_matching(props.type)}>
                <SettingsCheckbox
                    label={$t({defaultMessage: "Use in @-mention suggestions"})}
                    checked={props.use_for_user_matching}
                    on_change={props.on_matching}
                />
            </Show>
        </div>
    );
}

// The count of fields on the user card, without the one edited.
function summary_count(fields: readonly ProfileField[], except_id?: number): number {
    return fields.filter((field) => field.display_in_profile_summary && field.id !== except_id)
        .length;
}

export function AddProfileFieldDialog(props: {
    on_saved: () => void;
    on_close: () => void;
}): JSX.Element {
    const {state, account} = use_app();
    const fields = createMemo(() => read_profile_fields(state.settings_data));
    const types = createMemo(() => read_field_types(state.settings_data));
    // Default accounts that no field uses yet.
    const external_accounts = createMemo(() => {
        const used = new Set(
            fields()
                .filter((field) => field.type === EXTERNAL_ACCOUNT)
                .map((field) => parse_external_account(field.field_data)?.subtype),
        );
        return read_external_account_types(state.settings_data).filter(
            (external) => !used.has(external.key),
        );
    });
    const [type, set_type] = createSignal(SHORT_TEXT);
    // Empty until the user has chosen the type of account.
    const [subtype, set_subtype] = createSignal("");
    const [name, set_name] = createSignal("");
    const [hint, set_hint] = createSignal("");
    const [url_pattern, set_url_pattern] = createSignal("");
    const [choices, set_choices] = createSignal<EditorChoice[]>(with_empty_row([]));
    const [display, set_display] = createSignal(false);
    const [required, set_required] = createSignal(false);
    const [editable, set_editable] = createSignal(true);
    const [matching, set_matching] = createSignal(false);
    const summary_full = (): boolean =>
        summary_count(fields()) >= MAX_DISPLAY_IN_PROFILE_SUMMARY_FIELDS;
    const default_account = createMemo(() =>
        type() === EXTERNAL_ACCOUNT
            ? external_accounts().find((external) => external.key === subtype())
            : undefined,
    );

    const needs_account_type = (): boolean => type() === EXTERNAL_ACCOUNT && subtype() === "";
    const has_fixed_name = (): boolean => default_account() !== undefined || needs_account_type();

    // As in the web app, each type starts with its own defaults.
    const choose_type = (value: number): void => {
        const defaults = value === PRONOUNS ? pronouns_defaults() : {name: "", hint: ""};
        set_type(value);
        set_subtype("");
        set_name(defaults.name);
        set_hint(defaults.hint);
        set_display(value === PRONOUNS && !summary_full());
        set_matching(value === EXTERNAL_ACCOUNT);
    };
    const choose_subtype = (value: string): void => {
        set_subtype(value);
        if (value !== CUSTOM_SUBTYPE) {
            set_matching(!subtypes_not_for_matching.has(value));
        }
    };

    const type_id = createUniqueId();
    const subtype_id = createUniqueId();
    const name_id = createUniqueId();
    const hint_id = createUniqueId();
    const url_id = createUniqueId();

    return (
        <SettingsDialog
            title={$t({defaultMessage: "Add a new custom profile field"})}
            help_url="/help/custom-profile-fields#add-a-custom-profile-field"
            submit_label={$t({defaultMessage: "Add"})}
            on_submit={async () => {
                if (needs_account_type()) {
                    throw new UserError($t({defaultMessage: "Select an account type"}));
                }
                const params: ProfileFieldParams = {
                    name: default_account()?.name ?? name(),
                    hint: default_account()?.hint ?? hint(),
                    field_type: type(),
                    display_in_profile_summary: can_display_in_profile_summary(type()) && display(),
                    required: required(),
                    editable_by_user: editable(),
                };
                if (can_use_for_user_matching(type())) {
                    params.use_for_user_matching = matching();
                }
                if (type() === SELECT) {
                    params.field_data = choices_field_data(choices());
                } else if (type() === EXTERNAL_ACCOUNT) {
                    params.field_data =
                        subtype() === CUSTOM_SUBTYPE
                            ? {subtype: CUSTOM_SUBTYPE, url_pattern: url_pattern()}
                            : {subtype: subtype()};
                }
                await create_profile_field(account, params);
                props.on_saved();
            }}
            on_close={props.on_close}
        >
            <div class="profile-field-form">
                <SettingsField label={$t({defaultMessage: "Type"})} for_id={type_id}>
                    <SettingsSelect
                        id={type_id}
                        value={String(type())}
                        options={types().map((option) => ({
                            value: String(option.id),
                            label: option.name,
                        }))}
                        on_change={(value) => {
                            choose_type(Number(value));
                        }}
                    />
                </SettingsField>
                <Show when={type() === EXTERNAL_ACCOUNT}>
                    <SettingsField
                        label={$t({defaultMessage: "External accounts"})}
                        for_id={subtype_id}
                    >
                        <SettingsSelect
                            id={subtype_id}
                            value={subtype()}
                            options={[
                                ...(needs_account_type()
                                    ? [
                                          {
                                              value: "",
                                              label: $t({defaultMessage: "Select an account type"}),
                                          },
                                      ]
                                    : []),
                                {value: CUSTOM_SUBTYPE, label: $t({defaultMessage: "Custom"})},
                                ...external_accounts().map((external) => ({
                                    value: external.key,
                                    label: external.text,
                                })),
                            ]}
                            on_change={choose_subtype}
                        />
                    </SettingsField>
                </Show>
                <SettingsField label={$t({defaultMessage: "Label"})} for_id={name_id}>
                    <SettingsTextInput
                        id={name_id}
                        value={default_account()?.name ?? name()}
                        maxlength={MAX_NAME_LENGTH}
                        disabled={has_fixed_name()}
                        on_input={set_name}
                    />
                </SettingsField>
                <SettingsField
                    label={$t({defaultMessage: "Hint (up to 80 characters)"})}
                    for_id={hint_id}
                >
                    <SettingsTextInput
                        id={hint_id}
                        value={default_account()?.hint ?? hint()}
                        maxlength={MAX_HINT_LENGTH}
                        disabled={has_fixed_name()}
                        on_input={set_hint}
                    />
                </SettingsField>
                <Show when={type() === SELECT}>
                    <div class="settings-field">
                        <span class="settings-field-label">
                            {$t({defaultMessage: "Field choices"})}
                        </span>
                        <ChoicesEditor choices={choices()} on_change={set_choices} />
                    </div>
                </Show>
                <Show when={type() === EXTERNAL_ACCOUNT && subtype() === CUSTOM_SUBTYPE}>
                    <SettingsField label={$t({defaultMessage: "URL pattern"})} for_id={url_id}>
                        <SettingsTextInput
                            id={url_id}
                            type="url"
                            value={url_pattern()}
                            maxlength={1024}
                            placeholder="https://example.com/path/%(username)s"
                            on_input={set_url_pattern}
                        />
                    </SettingsField>
                </Show>
                <FieldFlags
                    type={type()}
                    display={display()}
                    display_disabled={summary_full() && !display()}
                    required={required()}
                    editable_by_user={editable()}
                    use_for_user_matching={matching()}
                    on_display={set_display}
                    on_required={set_required}
                    on_editable={set_editable}
                    on_matching={set_matching}
                />
            </div>
        </SettingsDialog>
    );
}

// How many users chose one of the values, in a list of options.
function users_with_values(
    state: ReturnType<typeof use_app>["state"],
    field_id: number,
    values: ReadonlySet<string>,
): number {
    let count = 0;
    for (const [user_id, details] of read_user_details(state.settings_data)) {
        const value = details.profile_data[String(field_id)];
        if (value !== undefined && values.has(value) && state.users[user_id]?.is_active === true) {
            count += 1;
        }
    }
    return count;
}

export function EditProfileFieldDialog(props: {
    on_saved: () => void;
    field_id: number;
    on_close: () => void;
}): JSX.Element {
    const {state, account} = use_app();
    const fields = createMemo(() => read_profile_fields(state.settings_data));
    const field = (): ProfileField | undefined =>
        fields().find((candidate) => candidate.id === props.field_id);
    const server_choices = createMemo(() => {
        const current = field();
        return current === undefined ? [] : parse_choices(current.field_data);
    });
    const server_external = createMemo(() => {
        const current = field();
        return current === undefined ? undefined : parse_external_account(current.field_data);
    });
    const type = (): number => field()?.type ?? SHORT_TEXT;
    // A default account, such as GitHub, comes with its label and hint.
    const has_fixed_name = (): boolean => {
        const external = server_external();
        return (
            type() === EXTERNAL_ACCOUNT &&
            external !== undefined &&
            external.subtype !== CUSTOM_SUBTYPE
        );
    };

    const [name, set_name] = create_form_value(() => field()?.name ?? "");
    const [hint, set_hint] = create_form_value(() => field()?.hint ?? "");
    const [url_pattern, set_url_pattern] = create_form_value(
        () => server_external()?.url_pattern ?? "",
    );
    const [choices, set_choices] = create_form_value<EditorChoice[]>(() =>
        with_empty_row(
            server_choices().map((choice) => ({...choice, existing: true, unlocked: false})),
        ),
    );
    const [display, set_display] = create_form_value(
        () => field()?.display_in_profile_summary ?? false,
    );
    const [required, set_required] = create_form_value(() => field()?.required ?? false);
    const [editable, set_editable] = create_form_value(() => field()?.editable_by_user ?? true);
    const [matching, set_matching] = create_form_value(
        () => field()?.use_for_user_matching ?? false,
    );
    // The deletion of options waits for a confirmation.
    const [confirm, set_confirm] = createSignal<
        {deleted: string[]; count: number; resolve: () => void; reject: () => void} | undefined
    >(undefined);

    const external_types = createMemo(() => read_external_account_types(state.settings_data));
    const summary_full = (): boolean =>
        summary_count(fields(), props.field_id) >= MAX_DISPLAY_IN_PROFILE_SUMMARY_FIELDS;

    const changes = (): ProfileFieldParams => {
        const result: ProfileFieldParams = {};
        if (name() !== field()?.name) {
            result.name = name();
        }
        if (hint() !== field()?.hint) {
            result.hint = hint();
        }
        if (type() === SELECT) {
            const data = choices_field_data(choices());
            if (JSON.stringify(data) !== JSON.stringify(choices_field_data(server_choices()))) {
                result.field_data = data;
            }
        } else if (
            type() === EXTERNAL_ACCOUNT &&
            server_external()?.subtype === CUSTOM_SUBTYPE &&
            url_pattern() !== server_external()?.url_pattern
        ) {
            result.field_data = {subtype: CUSTOM_SUBTYPE, url_pattern: url_pattern()};
        }
        if (display() !== field()?.display_in_profile_summary) {
            result.display_in_profile_summary = display();
        }
        if (required() !== field()?.required) {
            result.required = required();
        }
        if (editable() !== field()?.editable_by_user) {
            result.editable_by_user = editable();
        }
        if (can_use_for_user_matching(type()) && matching() !== field()?.use_for_user_matching) {
            result.use_for_user_matching = matching();
        }
        return result;
    };

    const has_changes = (): boolean => {
        const params = changes();
        // A list of options needs at least one.
        const has_no_options =
            params.field_data !== undefined && Object.keys(params.field_data).length === 0;
        return Object.keys(params).length > 0 && !has_no_options;
    };

    const name_id = createUniqueId();
    const hint_id = createUniqueId();
    const subtype_id = createUniqueId();
    const url_id = createUniqueId();

    return (
        <>
            <SettingsDialog
                title={$t({defaultMessage: "Edit custom profile field"})}
                submit_label={$t({defaultMessage: "Save changes"})}
                submit_disabled={!has_changes()}
                on_submit={async () => {
                    const params = changes();
                    const kept = new Set(
                        choices()
                            .filter((choice) => choice.text.trim() !== "")
                            .map((choice) => choice.value),
                    );
                    const deleted = server_choices().filter((choice) => !kept.has(choice.value));
                    if (deleted.length > 0) {
                        await new Promise<void>((resolve, reject) => {
                            set_confirm({
                                deleted: deleted.map((choice) => choice.text),
                                count: users_with_values(
                                    state,
                                    props.field_id,
                                    new Set(deleted.map((choice) => choice.value)),
                                ),
                                resolve,
                                reject() {
                                    // Back to the form, with nothing to show.
                                    reject(new UserError(""));
                                },
                            });
                        });
                    }
                    await update_profile_field(account, props.field_id, params);
                    props.on_saved();
                }}
                on_close={props.on_close}
            >
                <div class="profile-field-form">
                    <SettingsField label={$t({defaultMessage: "Label"})} for_id={name_id}>
                        <SettingsTextInput
                            id={name_id}
                            value={name()}
                            maxlength={MAX_NAME_LENGTH}
                            disabled={has_fixed_name()}
                            on_input={set_name}
                        />
                    </SettingsField>
                    <SettingsField label={$t({defaultMessage: "Hint"})} for_id={hint_id}>
                        <SettingsTextInput
                            id={hint_id}
                            value={hint()}
                            maxlength={MAX_HINT_LENGTH}
                            disabled={has_fixed_name()}
                            on_input={set_hint}
                        />
                    </SettingsField>
                    <Show when={type() === SELECT}>
                        <div class="settings-field">
                            <span class="settings-field-label">
                                {$t({defaultMessage: "Field choices"})}
                            </span>
                            <ChoicesEditor choices={choices()} on_change={set_choices} />
                        </div>
                    </Show>
                    <Show when={type() === EXTERNAL_ACCOUNT}>
                        <SettingsField
                            label={$t({defaultMessage: "External account type"})}
                            for_id={subtype_id}
                        >
                            <SettingsSelect
                                id={subtype_id}
                                value={server_external()?.subtype ?? CUSTOM_SUBTYPE}
                                disabled
                                options={[
                                    ...external_types().map((external) => ({
                                        value: external.key,
                                        label: external.text,
                                    })),
                                    {
                                        value: CUSTOM_SUBTYPE,
                                        label: $t({defaultMessage: "Custom"}),
                                    },
                                ]}
                                on_change={() => undefined}
                            />
                        </SettingsField>
                        <Show when={server_external()?.subtype === CUSTOM_SUBTYPE}>
                            <SettingsField
                                label={$t({defaultMessage: "URL pattern"})}
                                for_id={url_id}
                            >
                                <SettingsTextInput
                                    id={url_id}
                                    type="url"
                                    value={url_pattern()}
                                    maxlength={1024}
                                    on_input={set_url_pattern}
                                />
                            </SettingsField>
                        </Show>
                    </Show>
                    <FieldFlags
                        type={type()}
                        display={display()}
                        display_disabled={summary_full() && !display()}
                        required={required()}
                        editable_by_user={editable()}
                        use_for_user_matching={matching()}
                        on_display={set_display}
                        on_required={set_required}
                        on_editable={set_editable}
                        on_matching={set_matching}
                    />
                </div>
            </SettingsDialog>
            <Show when={confirm()}>
                {(current) => (
                    <SettingsDialog
                        title={$t(
                            {
                                defaultMessage:
                                    "{N, plural, one {Delete this option?} other {Delete these options?}}",
                            },
                            {N: current().deleted.length},
                        )}
                        submit_label={$t({defaultMessage: "Delete"})}
                        submit_variant="danger"
                        on_submit={async () => {
                            const pending = current();
                            set_confirm(undefined);
                            pending.resolve();
                            await Promise.resolve();
                        }}
                        on_close={() => {
                            const pending = confirm();
                            set_confirm(undefined);
                            pending?.reject();
                        }}
                    >
                        <p>
                            {$t_jsx(
                                current().count === 1
                                    ? {
                                          defaultMessage:
                                              "This will clear the <b>{field_name}</b> profile field for 1 user.",
                                      }
                                    : {
                                          defaultMessage:
                                              "This will clear the <b>{field_name}</b> profile field for {count} users.",
                                      },
                                {field_name: field()?.name ?? "", count: current().count, b: bold},
                            )}
                        </p>
                        <p class="settings-dialog-list-intro">
                            {current().deleted.length === 1
                                ? $t({defaultMessage: "Deleted option:"})
                                : $t({defaultMessage: "Deleted options:"})}
                        </p>
                        <ul class="settings-dialog-list">
                            <For each={current().deleted}>{(text) => <li>{text}</li>}</For>
                        </ul>
                    </SettingsDialog>
                )}
            </Show>
        </>
    );
}
