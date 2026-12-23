// Organization settings: Linkifiers, as zulip/zulip's
// settings_linkifiers.ts and linkifier_settings_admin.hbs
// (Apache-2.0). Administrators add, edit, delete and reorder them;
// everyone else sees the list.

import "./org_lists.css";
import "./linkifier_settings.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal, createUniqueId} from "solid-js";

import {UserError} from "../../api/error_text.ts";
import {create_row_reorder} from "../../controls/row_reorder.tsx";
import {create_form_value} from "../../forms/form_value.ts";
import {$t} from "../../i18n.ts";
import {EditIcon, LinkIcon, PlusIcon, TrashIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import {is_organization_admin} from "../../state/permissions.ts";
import type {Linkifier, LinkifierErrors, LinkifierFields} from "../api/linkifiers.ts";
import {
    add_linkifier,
    delete_linkifier,
    linkifier_alternative_templates_feature_level,
    linkifier_examples_feature_level,
    linkify_example,
    read_linkifier_errors,
    read_linkifiers,
    reorder_linkifiers,
    update_linkifier,
} from "../api/linkifiers.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsListIntro, tag_marker} from "../controls/settings_list.tsx";
import {SettingsListHeader} from "../controls/settings_list_header.tsx";
import {SaveStatusIndicator, create_save_status} from "../save_status.tsx";
import {
    SettingsButton,
    SettingsFieldError,
    SettingsFilterInput,
    SettingsTextInput,
} from "../settings_controls.tsx";
import {SettingsTable} from "../settings_table.tsx";

import {ExampleCard, HelpCenterText} from "./org_list_parts.tsx";
import {AdminOnlyBanner} from "./realm_section_shared.tsx";

const help_path = "/help/add-a-custom-linkifier";

function matches_filter(linkifier: Linkifier, query: string): boolean {
    return [
        linkifier.pattern,
        linkifier.url_template,
        linkifier.example_input ?? "",
        linkifier.reverse_template ?? "",
    ].some((value) => value.toLowerCase().includes(query));
}

function LinkifierExample(props: {linkifier: Linkifier}): JSX.Element {
    const parts = createMemo(() =>
        linkify_example(
            props.linkifier.example_input ?? "",
            props.linkifier.pattern,
            props.linkifier.url_template,
        ),
    );
    return (
        <span class="linkifier-example">
            <For each={parts()}>
                {(part) => (
                    <Show when={part.url} fallback={part.text}>
                        {(url) => (
                            <a
                                class="linkifier-example-link"
                                href={url()}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                {part.text}
                            </a>
                        )}
                    </Show>
                )}
            </For>
        </span>
    );
}

// A text field of the dialog, with its error below it.
function LinkifierTextField(props: {
    id: string;
    label: string;
    placeholder: string;
    value: string;
    error: string | undefined;
    on_input: (value: string) => void;
}): JSX.Element {
    return (
        <>
            <label class="org-list-dialog-label" for={props.id}>
                {props.label}
            </label>
            <SettingsTextInput
                id={props.id}
                class="org-list-dialog-input org-list-monospace-input"
                value={props.value}
                placeholder={props.placeholder}
                on_input={props.on_input}
            />
            <Show when={props.error}>
                {(error) => <SettingsFieldError>{error()}</SettingsFieldError>}
            </Show>
        </>
    );
}

// The add and edit dialog's fields, as linkifier_form_fields.hbs.
function LinkifierFormFields(props: {
    fields: LinkifierFields;
    on_change: (fields: LinkifierFields) => void;
    errors: LinkifierErrors;
    show_placeholders: boolean;
}): JSX.Element {
    const {state} = use_app();
    const id = createUniqueId();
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
                <LinkifierTextField
                    id={`${id}-example_input`}
                    label={$t({defaultMessage: "Example text to linkify"})}
                    placeholder="#2468"
                    value={props.fields.example_input}
                    error={props.errors.example_input}
                    on_input={(example_input) => {
                        set({example_input});
                    }}
                />
            </Show>
            <LinkifierTextField
                id={`${id}-pattern`}
                label={$t({defaultMessage: "Pattern"})}
                placeholder="#(?P<id>[0-9]+)"
                value={props.fields.pattern}
                error={props.errors.pattern}
                on_input={(pattern) => {
                    set({pattern});
                }}
            />
            <LinkifierTextField
                id={`${id}-url_template`}
                label={$t({defaultMessage: "URL template"})}
                placeholder="https://github.com/zulip/zulip/issues/{id}"
                value={props.fields.url_template}
                error={props.errors.url_template}
                on_input={(url_template) => {
                    set({url_template});
                }}
            />
            <Show when={has_examples()}>
                <LinkifierTextField
                    id={`${id}-reverse_template`}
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

function LinkifierDialog(props: {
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
            help_url={help_path}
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

// A URL that wraps after its slashes rather than inside a word.
function BreakableUrl(props: {url: string}): JSX.Element {
    return (
        <For each={props.url.split(/(?<=[^/]\/)(?=[^/])/)}>
            {(part) => (
                <>
                    {part}
                    <wbr />
                </>
            )}
        </For>
    );
}

type DialogState =
    {kind: "add"} | {kind: "edit"; linkifier: Linkifier} | {kind: "delete"; linkifier: Linkifier};

export function LinkifierSettings(): JSX.Element {
    const {state, account} = use_app();
    const [filter, set_filter] = createSignal("");
    const [dialog, set_dialog] = createSignal<DialogState | undefined>(undefined);
    const order_status = create_save_status();
    const [added, set_added] = createSignal(false);
    const linkifiers = createMemo(() => read_linkifiers(state.settings_data));
    const is_admin = (): boolean => is_organization_admin(state);
    const has_examples = (): boolean =>
        state.realm.zulip_feature_level >= linkifier_examples_feature_level;
    // Linkifiers added before Zulip 11 have no example.
    const shows_examples = createMemo(() =>
        linkifiers().some((linkifier) => (linkifier.example_input ?? "") !== ""),
    );
    const query = (): string => filter().trim().toLowerCase();

    const reorder = create_row_reorder({
        ids: () => linkifiers().map((linkifier) => linkifier.id),
        on_reorder(ids) {
            set_added(false);
            void order_status.run(async () => {
                await reorder_linkifiers(account, ids);
            });
        },
    });

    const rows = createMemo(() => {
        const by_id = new Map(linkifiers().map((linkifier) => [linkifier.id, linkifier]));
        return reorder
            .order()
            .flatMap((id) => {
                const linkifier = by_id.get(id);
                return linkifier === undefined ? [] : [linkifier];
            })
            .filter((linkifier) => matches_filter(linkifier, query()));
    });
    // As the web app, rows move only while the whole list shows.
    const can_drag = (): boolean => is_admin() && query() === "";

    const columns = createMemo(() => [
        ...(has_examples()
            ? [
                  {
                      label: shows_examples() ? (
                          $t({defaultMessage: "Example"})
                      ) : (
                          // The column is only as wide as the handles.
                          <span class="visually-hidden">{$t({defaultMessage: "Example"})}</span>
                      ),
                      ...(shows_examples() && {class: "linkifier-example-column"}),
                  },
              ]
            : []),
        {label: $t({defaultMessage: "Pattern"})},
        {label: $t({defaultMessage: "URL template"})},
        ...(has_examples()
            ? [
                  {
                      label: (
                          <span class="linkifier-convert-heading">
                              {$t({defaultMessage: "Convert"})}
                              <LinkIcon class="linkifier-convert-heading-icon" />
                          </span>
                      ),
                      class: "linkifier-convert-column",
                  },
              ]
            : []),
        ...(is_admin()
            ? [{label: $t({defaultMessage: "Actions"}), class: "settings-table-actions-column"}]
            : []),
    ]);

    return (
        <div class="linkifier-settings">
            <AdminOnlyBanner />
            <SettingsListIntro>
                {$t({
                    defaultMessage:
                        "Configure regular expression patterns that will be used to automatically transform any matching text in Zulip messages and topics into links.",
                })}
            </SettingsListIntro>
            <SettingsListIntro>
                {$t({
                    defaultMessage:
                        "Linkifiers make it easy to refer to issues or tickets in third party issue trackers, like GitHub, Salesforce, Zendesk, and others.",
                })}
            </SettingsListIntro>
            <SettingsListIntro>
                <HelpCenterText
                    path={help_path}
                    text={$t(
                        {
                            defaultMessage:
                                "For more examples, see the <z-link>help center documentation</z-link> on adding linkifiers.",
                        },
                        {"z-link": tag_marker},
                    )}
                />
            </SettingsListIntro>
            <SettingsListHeader title={$t({defaultMessage: "Linkifiers"})}>
                <Show
                    when={added()}
                    fallback={<SaveStatusIndicator status={order_status.status()} />}
                >
                    <span class="settings-save-status settings-save-status-saved" role="status">
                        {$t({defaultMessage: "Custom linkifier added!"})}
                    </span>
                </Show>
                <SettingsFilterInput
                    value={filter()}
                    on_input={set_filter}
                    label={$t({defaultMessage: "Filter linkifiers"})}
                />
                <Show when={is_admin()}>
                    <SettingsButton
                        variant="quiet"
                        icon={<PlusIcon class="settings-button-icon" />}
                        on_click={() => {
                            set_dialog({kind: "add"});
                        }}
                    >
                        {$t({defaultMessage: "Add linkifier"})}
                    </SettingsButton>
                </Show>
            </SettingsListHeader>
            <SettingsTable
                label={$t({defaultMessage: "Linkifiers"})}
                columns={columns()}
                has_rows={rows().length > 0}
                empty_message={
                    linkifiers().length > 0
                        ? $t({defaultMessage: "No linkifiers match your current filter."})
                        : $t({defaultMessage: "No linkifiers configured."})
                }
            >
                <For each={rows()} keyed={(linkifier) => linkifier.id}>
                    {(linkifier) => (
                        <tr
                            class={[
                                "settings-table-row",
                                {
                                    "settings-table-row-dragged":
                                        reorder.dragged() === linkifier().id,
                                },
                            ]}
                            data-linkifier-id={linkifier().id}
                            {...(can_drag() ? reorder.row_props(linkifier().id) : {})}
                        >
                            <Show when={has_examples()}>
                                <td
                                    class={[
                                        "settings-table-cell linkifier-example-cell",
                                        {"settings-table-cell-truncate": shows_examples()},
                                    ]}
                                >
                                    <span class="linkifier-example-cell-content">
                                        <Show when={can_drag()}>
                                            <reorder.Handle
                                                id={linkifier().id}
                                                label={$t({defaultMessage: "Move linkifier"})}
                                            />
                                        </Show>
                                        <LinkifierExample linkifier={linkifier()} />
                                    </span>
                                </td>
                            </Show>
                            <td class="settings-table-cell settings-table-cell-wrap settings-table-cell-line">
                                <span class="linkifier-pattern-content">
                                    <Show when={can_drag() && !has_examples()}>
                                        <reorder.Handle
                                            id={linkifier().id}
                                            label={$t({defaultMessage: "Move linkifier"})}
                                        />
                                    </Show>
                                    <span class="org-list-monospace">{linkifier().pattern}</span>
                                </span>
                            </td>
                            <td class="settings-table-cell settings-table-cell-wrap settings-table-cell-line">
                                <span class="org-list-monospace linkifier-url">
                                    <BreakableUrl url={linkifier().url_template} />
                                </span>
                            </td>
                            <Show when={has_examples()}>
                                <td class="settings-table-cell linkifier-convert-cell settings-table-cell-wide-only">
                                    <input
                                        type="checkbox"
                                        class="field-checkbox settings-checkbox-input"
                                        checked={(linkifier().reverse_template ?? "") !== ""}
                                        disabled
                                        aria-label={$t({
                                            defaultMessage:
                                                "Auto-convert pasted URLs matching the template to",
                                        })}
                                        data-tooltip={
                                            is_admin()
                                                ? $t({
                                                      defaultMessage:
                                                          "Edit the linkifier to modify",
                                                  })
                                                : undefined
                                        }
                                    />
                                </td>
                            </Show>
                            <Show when={is_admin()}>
                                <td class="settings-table-cell settings-table-actions-cell">
                                    <div class="settings-table-actions">
                                        <SettingsIconButton
                                            label={$t({defaultMessage: "Edit"})}
                                            icon={EditIcon}
                                            class="org-list-edit-button"
                                            on_click={() => {
                                                set_dialog({kind: "edit", linkifier: linkifier()});
                                            }}
                                        />
                                        <SettingsIconButton
                                            label={$t({defaultMessage: "Delete"})}
                                            icon={TrashIcon}
                                            intent="danger"
                                            on_click={() => {
                                                set_dialog({
                                                    kind: "delete",
                                                    linkifier: linkifier(),
                                                });
                                            }}
                                        />
                                    </div>
                                </td>
                            </Show>
                        </tr>
                    )}
                </For>
            </SettingsTable>
            <Switch>
                <Match when={dialog()?.kind === "add"}>
                    <LinkifierDialog
                        on_added={() => {
                            set_added(true);
                        }}
                        on_close={() => {
                            set_dialog(undefined);
                        }}
                    />
                </Match>
                <Match
                    when={(() => {
                        const current = dialog();
                        return current?.kind === "edit" ? current.linkifier : undefined;
                    })()}
                >
                    {(linkifier) => (
                        <LinkifierDialog
                            linkifier={linkifier()}
                            on_close={() => {
                                set_dialog(undefined);
                            }}
                        />
                    )}
                </Match>
                <Match
                    when={(() => {
                        const current = dialog();
                        return current?.kind === "delete" ? current.linkifier : undefined;
                    })()}
                >
                    {(linkifier) => (
                        <SettingsDialog
                            title={$t({defaultMessage: "Delete linkifier?"})}
                            submit_label={$t({defaultMessage: "Confirm"})}
                            submit_variant="danger"
                            on_submit={async () => {
                                await delete_linkifier(account, linkifier().id);
                            }}
                            on_close={() => {
                                set_dialog(undefined);
                            }}
                        >
                            <p class="org-list-dialog-text">
                                {$t({defaultMessage: "This action cannot be undone."})}
                            </p>
                        </SettingsDialog>
                    )}
                </Match>
            </Switch>
        </div>
    );
}
