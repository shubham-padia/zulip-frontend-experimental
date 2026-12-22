// Organization settings: Code playgrounds, as zulip/zulip's
// settings_playgrounds.ts and playground_settings_admin.hbs
// (Apache-2.0). Administrators add and delete them; everyone else
// sees the list.

import "./org_lists.css";
import "./playground_settings.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId} from "solid-js";

import {$t, intl} from "../../i18n.ts";
import {TrashIcon} from "../../icons.tsx";
import {use_server_page_url} from "../../routing/server_page_url.ts";
import {use_app} from "../../state/app_context.ts";
import {is_organization_admin} from "../../state/permissions.ts";
import pygments_data from "../../typeahead/pygments_data.json";
import {get_language_names} from "../../typeahead/typeahead_helper.ts";
import type {Playground} from "../api/playgrounds.ts";
import {add_playground, delete_playground, read_playgrounds} from "../api/playgrounds.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsListIntro, tag_marker} from "../controls/settings_list.tsx";
import {SettingsListHeader} from "../controls/settings_list_header.tsx";
import {
    HelpLink,
    SettingsButton,
    SettingsFilterInput,
    SettingsTextInput,
    error_message,
} from "../settings_controls.tsx";
import {SettingsTable} from "../settings_table.tsx";

import {ExampleCard, HelpCenterText} from "./org_list_parts.tsx";
import {compare_text, create_table_sort} from "./table_sort.ts";

const help_path = "/help/code-blocks#code-playgrounds";

type SortKey = "pygments_language" | "name" | "url_template";

// Pygments' languages by their pretty names, the most used first, as
// the web app's language typeahead offers them. The labels have the
// short names, such as "js", so that typing one finds the language.
function language_suggestions(): {name: string; label: string}[] {
    const languages: Record<string, {priority: number; pretty_name: string} | undefined> =
        pygments_data.langs;
    const priorities = new Map<string, number>();
    const aliases = new Map<string, string[]>();
    for (const alias of get_language_names()) {
        const language = languages[alias];
        if (language !== undefined) {
            priorities.set(
                language.pretty_name,
                Math.max(priorities.get(language.pretty_name) ?? 0, language.priority),
            );
            aliases.set(language.pretty_name, [
                ...(aliases.get(language.pretty_name) ?? []),
                alias,
            ]);
        }
    }
    return [...priorities]
        .toSorted(([name_a, a], [name_b, b]) => b - a || name_a.localeCompare(name_b))
        .map(([name]) => ({
            name,
            label: `${name} (${intl.formatList(aliases.get(name) ?? [], {type: "conjunction", style: "narrow"})})`,
        }));
}

function AddPlaygroundForm(): JSX.Element {
    const {account} = use_app();
    const server_page_url = use_server_page_url();
    const id = createUniqueId();
    const [language, set_language] = createSignal("");
    const [name, set_name] = createSignal("");
    const [url_template, set_url_template] = createSignal("");
    const [submitting, set_submitting] = createSignal(false);
    const [status, set_status] = createSignal<
        {kind: "added"} | {kind: "failed"; message: string} | undefined
    >(undefined);
    let status_timer: ReturnType<typeof setTimeout> | undefined;

    const submit = async (): Promise<void> => {
        set_submitting(true);
        set_status(undefined);
        clearTimeout(status_timer);
        try {
            await add_playground(account, {
                name: name(),
                pygments_language: language(),
                url_template: url_template(),
            });
            set_language("");
            set_name("");
            set_url_template("");
            set_status({kind: "added"});
            // As the web app, the success note goes after 3 seconds.
            status_timer = setTimeout(() => {
                set_status(undefined);
            }, 3000);
        } catch (error) {
            set_status({kind: "failed", message: error_message(error)});
        } finally {
            set_submitting(false);
        }
    };

    return (
        <form
            class="playground-add-form"
            onSubmit={(event) => {
                event.preventDefault();
                void submit();
            }}
        >
            <div class="playground-add-form-header">
                <h3 class="playground-add-form-title">
                    {$t({defaultMessage: "Add a new code playground"})}
                </h3>
                <HelpLink url={server_page_url(help_path)} />
            </div>
            <div class="playground-add-form-body">
                <Show when={status()}>
                    {(current) => (
                        <p
                            class={[
                                "playground-add-form-status",
                                {
                                    "playground-add-form-status-failed":
                                        current().kind === "failed",
                                },
                            ]}
                            role="status"
                        >
                            {(() => {
                                const value = current();
                                return value.kind === "failed"
                                    ? $t(
                                          {defaultMessage: "Failed: {error}"},
                                          {error: value.message},
                                      )
                                    : $t({defaultMessage: "Custom playground added!"});
                            })()}
                        </p>
                    )}
                </Show>
                <div class="playground-add-form-row">
                    <div class="playground-add-form-field">
                        <label class="org-list-dialog-label" for={`${id}-language`}>
                            {$t({defaultMessage: "Language"})}
                        </label>
                        <input
                            id={`${id}-language`}
                            type="text"
                            class="settings-text-input org-list-dialog-input"
                            list={`${id}-languages`}
                            autocomplete="off"
                            placeholder="Rust"
                            value={language()}
                            onInput={(event) => {
                                set_language(event.currentTarget.value);
                            }}
                        />
                        <datalist id={`${id}-languages`}>
                            <For each={language_suggestions()}>
                                {(suggestion) => (
                                    <option value={suggestion.name}>{suggestion.label}</option>
                                )}
                            </For>
                        </datalist>
                    </div>
                    <div class="playground-add-form-field">
                        <label class="org-list-dialog-label" for={`${id}-name`}>
                            {$t({defaultMessage: "Name"})}
                        </label>
                        <SettingsTextInput
                            id={`${id}-name`}
                            class="org-list-dialog-input"
                            value={name()}
                            placeholder="Rust playground"
                            on_input={set_name}
                        />
                    </div>
                </div>
                <label class="org-list-dialog-label" for={`${id}-url-template`}>
                    {$t({defaultMessage: "URL template"})}
                </label>
                <SettingsTextInput
                    id={`${id}-url-template`}
                    class="org-list-dialog-input org-list-monospace-input"
                    value={url_template()}
                    placeholder="https://play.rust-lang.org/?code={code}"
                    on_input={set_url_template}
                />
                <SettingsButton
                    variant="quiet"
                    type="submit"
                    class="playground-add-form-submit"
                    disabled={submitting()}
                >
                    {$t({defaultMessage: "Add code playground"})}
                </SettingsButton>
            </div>
        </form>
    );
}

export function PlaygroundSettings(): JSX.Element {
    const {state, account} = use_app();
    const [filter, set_filter] = createSignal("");
    const [deleting, set_deleting] = createSignal<Playground | undefined>(undefined);
    const sort = create_table_sort<SortKey>("pygments_language");
    const playgrounds = createMemo(() => read_playgrounds(state.settings_data));
    const is_admin = (): boolean => is_organization_admin(state);

    const rows = createMemo(() => {
        const query = filter().trim().toLowerCase();
        return sort.sort(
            playgrounds().filter(
                (playground) =>
                    playground.name.toLowerCase().includes(query) ||
                    playground.pygments_language.toLowerCase().includes(query),
            ),
            {
                name: (a, b) => compare_text(a.name, b.name),
                pygments_language: (a, b) => compare_text(a.pygments_language, b.pygments_language),
                url_template: (a, b) => compare_text(a.url_template, b.url_template),
            },
        );
    });

    return (
        <div class="playground-settings">
            <SettingsListIntro>
                <HelpCenterText
                    path="/help/code-blocks"
                    text={$t(
                        {
                            defaultMessage:
                                "Code playgrounds are interactive in-browser development environments, that are designed to make it convenient to edit and debug code. Zulip <z-link-code-blocks>code blocks</z-link-code-blocks> that are tagged with a programming language will have a button visible on hover that allows users to open the code block on the code playground site.",
                        },
                        {"z-link-code-blocks": tag_marker},
                    )}
                />
            </SettingsListIntro>
            <SettingsListIntro>
                {$t({
                    defaultMessage:
                        "For example, to configure a code playground for code blocks tagged as Rust, you can set:",
                })}
            </SettingsListIntro>
            <ExampleCard
                class="settings-list-intro-part"
                rows={[
                    {label: $t({defaultMessage: "Language"}), code: "Rust"},
                    {label: $t({defaultMessage: "Name"}), code: "Rust playground"},
                    {
                        label: $t({defaultMessage: "URL template"}),
                        code: "https://play.rust-lang.org/?code={code}",
                    },
                ]}
            />
            <SettingsListIntro>
                <HelpCenterText
                    path={help_path}
                    text={$t(
                        {
                            defaultMessage:
                                "For more examples and technical details, see the <z-link>help center documentation</z-link> on adding code playgrounds.",
                        },
                        {"z-link": tag_marker},
                    )}
                />
            </SettingsListIntro>
            <Show when={is_admin()}>
                <AddPlaygroundForm />
            </Show>
            <SettingsListHeader title={$t({defaultMessage: "Code playgrounds"})}>
                <SettingsFilterInput
                    value={filter()}
                    on_input={set_filter}
                    label={$t({defaultMessage: "Filter code playgrounds"})}
                />
            </SettingsListHeader>
            <SettingsTable
                label={$t({defaultMessage: "Code playgrounds"})}
                columns={[
                    {
                        label: $t({defaultMessage: "Language"}),
                        sort: sort.column("pygments_language"),
                    },
                    {label: $t({defaultMessage: "Name"}), sort: sort.column("name")},
                    {
                        label: $t({defaultMessage: "URL template"}),
                        sort: sort.column("url_template"),
                    },
                    ...(is_admin()
                        ? [
                              {
                                  label: $t({defaultMessage: "Actions"}),
                                  class: "settings-table-actions-column",
                              },
                          ]
                        : []),
                ]}
                has_rows={rows().length > 0}
                empty_message={
                    playgrounds().length > 0
                        ? $t({defaultMessage: "No playgrounds match your current filter."})
                        : $t({defaultMessage: "No playgrounds configured."})
                }
            >
                <For each={rows()}>
                    {(playground) => (
                        <tr class="settings-table-row" data-playground-id={playground.id}>
                            <td class="settings-table-cell">{playground.pygments_language}</td>
                            <td class="settings-table-cell">{playground.name}</td>
                            <td class="settings-table-cell settings-table-cell-wrap">
                                <span class="org-list-monospace">{playground.url_template}</span>
                            </td>
                            <Show when={is_admin()}>
                                <td class="settings-table-cell">
                                    <div class="settings-table-actions">
                                        <SettingsIconButton
                                            label={$t({defaultMessage: "Delete"})}
                                            icon={TrashIcon}
                                            intent="danger"
                                            on_click={() => {
                                                set_deleting(playground);
                                            }}
                                        />
                                    </div>
                                </td>
                            </Show>
                        </tr>
                    )}
                </For>
            </SettingsTable>
            <Show when={deleting()}>
                {(playground) => (
                    <SettingsDialog
                        title={$t({defaultMessage: "Delete code playground?"})}
                        submit_label={$t({defaultMessage: "Confirm"})}
                        submit_variant="danger"
                        on_submit={async () => {
                            await delete_playground(account, playground().id);
                        }}
                        on_close={() => {
                            set_deleting(undefined);
                        }}
                    >
                        <p class="org-list-dialog-text">
                            {$t({defaultMessage: "This action cannot be undone."})}
                        </p>
                    </SettingsDialog>
                )}
            </Show>
        </div>
    );
}
