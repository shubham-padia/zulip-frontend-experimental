// The dialog that adds or edits a linkifier, as zulip/zulip's
// web/templates/settings/linkifier_form_fields.hbs (Apache-2.0).

import "./org_lists.css";
import "./linkifier_settings.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal} from "solid-js";

import {UserError} from "../../api/error_text.ts";
import {create_form_value} from "../../forms/form_value.ts";
import {$t} from "../../i18n.ts";
import {TrashIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import type {Linkifier} from "../../state/types.ts";
import type {LinkifierErrors, LinkifierFields} from "../api/linkifiers.ts";
import {
    add_linkifier,
    linkifier_alternative_templates_feature_level,
    linkifier_examples_feature_level,
    read_linkifier_errors,
    update_linkifier,
} from "../api/linkifiers.ts";
import {DialogTextField} from "../controls/dialog_text_field.tsx";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsFieldError, SettingsTextInput} from "../settings_controls.tsx";

import {ExampleCard} from "./org_list_parts.tsx";

export const linkifier_help_path = "/help/add-a-custom-linkifier";

// The add and edit dialog's fields, as linkifier_form_fields.hbs.
function LinkifierFormFields(props: {
    fields: LinkifierFields;
    on_change: (fields: LinkifierFields) => void;
    errors: LinkifierErrors;
    show_placeholders: boolean;
}): JSX.Element {
    const {state} = use_app();
    const has_examples = (): boolean =>
        state.realm.zulip_feature_level >= linkifier_examples_feature_level;
    const has_alternatives = (): boolean =>
        state.realm.zulip_feature_level >= linkifier_alternative_templates_feature_level;
    const set = (changes: Partial<LinkifierFields>): void => {
        props.on_change({...props.fields, ...changes});
    };
    // As the web app, the list always ends with an empty row to type
    // a new template in.
    const alternative_rows = (): string[] => [...props.fields.alternative_url_templates, ""];

    return (
        <>
            <Show when={has_examples()}>
                <DialogTextField
                    monospace
                    label={$t({defaultMessage: "Example text to linkify"})}
                    placeholder="#2468"
                    value={props.fields.example_input}
                    error={props.errors.example_input}
                    on_input={(example_input) => {
                        set({example_input});
                    }}
                />
            </Show>
            <DialogTextField
                monospace
                label={$t({defaultMessage: "Pattern"})}
                placeholder="#(?P<id>[0-9]+)"
                autofocus
                value={props.fields.pattern}
                error={props.errors.pattern}
                on_input={(pattern) => {
                    set({pattern});
                }}
            />
            <DialogTextField
                monospace
                label={$t({defaultMessage: "URL template"})}
                placeholder="https://github.com/zulip/zulip/issues/{id}"
                value={props.fields.url_template}
                error={props.errors.url_template}
                on_input={(url_template) => {
                    set({url_template});
                }}
            />
            <Show when={has_examples()}>
                <DialogTextField
                    monospace
                    label={$t({
                        defaultMessage: "Auto-convert pasted URLs matching the template to",
                    })}
                    placeholder="#{id}"
                    value={props.fields.reverse_template}
                    error={props.errors.reverse_template}
                    on_input={(reverse_template) => {
                        set({reverse_template});
                    }}
                />
            </Show>
            <Show when={has_alternatives()}>
                <span class="org-list-dialog-label">
                    {$t({defaultMessage: "Alternative URL templates for auto-conversion"})}
                </span>
                <div class="linkifier-alternative-templates">
                    <For each={alternative_rows()} keyed={false}>
                        {(template, index) => (
                            <div class="linkifier-alternative-template-row">
                                <SettingsTextInput
                                    class="org-list-dialog-input org-list-monospace-input"
                                    value={template()}
                                    label={$t({
                                        defaultMessage:
                                            "Alternative URL templates for auto-conversion",
                                    })}
                                    {...(props.show_placeholders &&
                                        index === 0 && {
                                            placeholder: "https://github.com/zulip/zulip/pull/{id}",
                                        })}
                                    on_input={(value) => {
                                        const templates = [
                                            ...props.fields.alternative_url_templates,
                                        ];
                                        templates[index] = value;
                                        set({alternative_url_templates: templates});
                                    }}
                                />
                                <SettingsIconButton
                                    label={$t({defaultMessage: "Delete"})}
                                    icon={TrashIcon}
                                    intent="danger"
                                    disabled={
                                        index >= props.fields.alternative_url_templates.length
                                    }
                                    on_click={() => {
                                        set({
                                            alternative_url_templates:
                                                props.fields.alternative_url_templates.filter(
                                                    (_template, position) => position !== index,
                                                ),
                                        });
                                    }}
                                />
                            </div>
                        )}
                    </For>
                </div>
                <Show when={props.errors.alternative_url_templates}>
                    {(error) => <SettingsFieldError>{error()}</SettingsFieldError>}
                </Show>
            </Show>
        </>
    );
}

function trimmed_fields(fields: LinkifierFields): LinkifierFields {
    return {
        pattern: fields.pattern.trim(),
        url_template: fields.url_template.trim(),
        example_input: fields.example_input.trim(),
        reverse_template: fields.reverse_template.trim(),
        alternative_url_templates: fields.alternative_url_templates
            .map((template) => template.trim())
            .filter((template) => template !== ""),
    };
}

export function LinkifierDialog(props: {
    linkifier?: Linkifier;
    on_added?: () => void;
    on_close: () => void;
}): JSX.Element {
    const {state, account} = use_app();
    const [fields, set_fields] = create_form_value<LinkifierFields>(() => ({
        pattern: props.linkifier?.pattern ?? "",
        url_template: props.linkifier?.url_template ?? "",
        example_input: props.linkifier?.example_input ?? "",
        reverse_template: props.linkifier?.reverse_template ?? "",
        alternative_url_templates: props.linkifier?.alternative_url_templates ?? [],
    }));
    const [errors, set_errors] = createSignal<LinkifierErrors>({});
    const is_edit = (): boolean => props.linkifier !== undefined;
    const has_examples = (): boolean =>
        state.realm.zulip_feature_level >= linkifier_examples_feature_level;

    const submit = async (): Promise<void> => {
        const values = trimmed_fields(fields());
        const feature_level = state.realm.zulip_feature_level;
        set_errors({});
        try {
            await (props.linkifier === undefined
                ? add_linkifier(account, values, feature_level)
                : update_linkifier(account, props.linkifier.id, values, feature_level));
        } catch (error) {
            const field_errors = read_linkifier_errors(error);
            if (field_errors === undefined) {
                throw error;
            }
            set_errors(field_errors);
            // The fields show their own.
            throw new UserError(field_errors.__all__ ?? "");
        }
        props.on_added?.();
    };

    return (
        <SettingsDialog
            title={
                is_edit()
                    ? $t({defaultMessage: "Edit linkifier"})
                    : $t({defaultMessage: "Add a new linkifier"})
            }
            help_url={linkifier_help_path}
            submit_label={
                is_edit() ? $t({defaultMessage: "Save changes"}) : $t({defaultMessage: "Add"})
            }
            on_submit={submit}
            on_close={props.on_close}
        >
            <Show when={!is_edit()}>
                <ExampleCard
                    heading={$t({
                        defaultMessage:
                            "For instance, you can add a linkifier that automatically turns #2468 into a link to the GitHub issue in the Zulip repository with:",
                    })}
                    rows={[
                        ...(has_examples()
                            ? [
                                  {
                                      label: $t({defaultMessage: "Example text to linkify"}),
                                      code: "#2468",
                                  },
                              ]
                            : []),
                        {label: $t({defaultMessage: "Pattern"}), code: "#(?P<id>[0-9]+)"},
                        {
                            label: $t({defaultMessage: "URL template"}),
                            code: "https://github.com/zulip/zulip/issues/{id}",
                        },
                        ...(has_examples()
                            ? [
                                  {
                                      label: $t({
                                          defaultMessage:
                                              "Auto-convert pasted URLs matching the template to",
                                      }),
                                      code: "#{id}",
                                  },
                              ]
                            : []),
                        ...(state.realm.zulip_feature_level >=
                        linkifier_alternative_templates_feature_level
                            ? [
                                  {
                                      label: $t({
                                          defaultMessage:
                                              "Alternative URL templates for auto-conversion",
                                      }),
                                      code: "https://github.com/zulip/zulip/pull/{id}",
                                  },
                              ]
                            : []),
                    ]}
                />
            </Show>
            <LinkifierFormFields
                fields={fields()}
                on_change={set_fields}
                errors={errors()}
                show_placeholders={!is_edit()}
            />
        </SettingsDialog>
    );
}
