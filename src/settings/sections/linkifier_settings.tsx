// Organization settings: Linkifiers, as zulip/zulip's
// settings_linkifiers.ts and linkifier_settings_admin.hbs
// (Apache-2.0). Administrators add, edit, delete and reorder them;
// everyone else sees the list.

import "./org_lists.css";
import "./linkifier_settings.css";
import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal} from "solid-js";

import {create_row_reorder} from "../../controls/row_reorder.tsx";
import {$t} from "../../i18n.ts";
import {EditIcon, LinkIcon, TrashIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import {is_organization_admin} from "../../state/permissions.ts";
import type {Linkifier} from "../api/linkifiers.ts";
import {
    delete_linkifier,
    linkifier_examples_feature_level,
    linkify_example,
    read_linkifiers,
    reorder_linkifiers,
} from "../api/linkifiers.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsListIntro, tag_marker} from "../controls/settings_list.tsx";
import {SettingsAddButton, SettingsListHeader} from "../controls/settings_list_header.tsx";
import {SaveStatusIndicator, create_save_status} from "../save_status.tsx";
import {SettingsFilterInput} from "../settings_controls.tsx";
import {SettingsTable} from "../settings_table.tsx";

import {LinkifierDialog, linkifier_help_path} from "./linkifier_dialog.tsx";
import {HelpCenterText} from "./org_list_parts.tsx";
import {AdminOnlyBanner} from "./realm_section_shared.tsx";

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
    // Without examples, the column holds only the handles that move the
    // rows.
    const shows_example_column = (): boolean => has_examples() && (shows_examples() || is_admin());
    const query = (): string => filter().trim().toLowerCase();

    const reorder = create_row_reorder({
        ids: () => linkifiers().map((linkifier) => linkifier.id),
        async on_reorder(ids) {
            set_added(false);
            return order_status.run(async () => {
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
        ...(shows_example_column()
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
                    path={linkifier_help_path}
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
                    <SettingsAddButton
                        text={$t({defaultMessage: "Add linkifier"})}
                        on_click={() => {
                            set_dialog({kind: "add"});
                        }}
                    />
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
                            <Show when={shows_example_column()}>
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
