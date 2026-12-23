// The organization's data exports and its members' export
// permissions, as zulip/zulip's web/src/settings_exports.ts with its
// data_exports_admin.hbs and start_export_modal.hbs templates
// (Apache-2.0).

import "./people_table.css";
import "./org_lists.css";
import "./data_exports.css";
import "../../controls/text_link.css";
import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, onSettled} from "solid-js";

import {error_text} from "../../api/error_text.ts";
import {HelpLink} from "../../controls/help_link.tsx";
import {Spinner} from "../../controls/spinner.tsx";
import {relative_time_string} from "../../dates.ts";
import {$t} from "../../i18n.ts";
import {TrashIcon} from "../../icons.tsx";
import {SegmentedTabs} from "../../layout/segmented_tabs.tsx";
import {use_app} from "../../state/app_context.ts";
import {is_organization_admin} from "../../state/permissions.ts";
import {$t_jsx} from "../../t_jsx.tsx";
import {LazyRows} from "../../views/lazy_rows.tsx";
import type {ExportConsent, RealmExport} from "../api/organization.ts";
import {delete_export, get_export_consents, get_exports} from "../api/organization.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsListIntro} from "../controls/settings_list.tsx";
import {SettingsListHeader} from "../controls/settings_list_header.tsx";
import {SettingsUserPill} from "../controls/settings_user_pill.tsx";
import {
    SettingsBanner,
    SettingsButton,
    SettingsFilterInput,
    SettingsSelect,
    SettingsSubsection,
} from "../settings_controls.tsx";
import {SettingsTable} from "../settings_table.tsx";

import {
    current_consents,
    current_exports,
    export_type_description,
    normalize_export_type,
} from "./export_data.ts";
import {StartExportDialog} from "./start_export_dialog.tsx";
import {compare_numbers, compare_text, create_table_sort} from "./table_sort.ts";

type ExportsTab = "data-exports" | "export-permissions";

export function DataExportsSection(): JSX.Element {
    const {state, account} = use_app();
    const is_admin = createMemo(() => is_organization_admin(state));
    const [fetched_exports, set_fetched_exports] = createSignal<RealmExport[] | undefined>(
        undefined,
    );
    const [fetched_consents, set_fetched_consents] = createSignal<ExportConsent[]>([]);
    const [failure, set_failure] = createSignal<string | undefined>(undefined);
    const [status, set_status] = createSignal<string | undefined>(undefined);
    const [tab, set_tab] = createSignal<ExportsTab>("data-exports");
    const [show_start, set_show_start] = createSignal(false);
    const [delete_id, set_delete_id] = createSignal<number | undefined>(undefined);
    const sort = create_table_sort<"user" | "export_time">("user");
    const [consent_filter, set_consent_filter] = createSignal<"granted" | "not-granted">("granted");
    const [consent_text, set_consent_text] = createSignal("");
    const now = new Date();

    onSettled(() => {
        void (async () => {
            try {
                const [exports, consents] = await Promise.all([
                    get_exports(account),
                    get_export_consents(account),
                ]);
                set_fetched_exports(exports);
                set_fetched_consents(consents);
            } catch (error) {
                set_failure(error_text(error));
            }
        })();
    });

    const exports = createMemo(() => current_exports(state.settings_data, fetched_exports()));
    const consents = createMemo(() => current_consents(state, fetched_consents()));
    const user_name = (user_id: number): string => state.users[user_id]?.full_name ?? "";
    const export_rows = createMemo(() =>
        sort.sort<RealmExport>(exports() ?? [], {
            user: (a, b) => compare_text(user_name(a.acting_user_id), user_name(b.acting_user_id)),
            export_time: (a, b) => compare_numbers(a.export_time, b.export_time),
        }),
    );
    const consent_rows = createMemo(() => {
        const query = consent_text().trim().toLowerCase();
        return consents()
            .filter(
                (consent) =>
                    consent.consented === (consent_filter() === "granted") &&
                    user_name(consent.user_id).toLowerCase().includes(query),
            )
            .toSorted((a, b) => compare_text(user_name(a.user_id), user_name(b.user_id)));
    });

    return (
        <div class="data-exports-section">
            <SettingsSubsection plain>
                <h3 class="data-exports-title">
                    {$t({defaultMessage: "Export organization"})}
                    <HelpLink url="/help/export-your-organization" />
                </h3>
                <SettingsListIntro>
                    {$t({
                        defaultMessage:
                            "Your organization’s data will be exported in a format designed for imports into Zulip Cloud or a self-hosted installation of Zulip.",
                    })}{" "}
                    {$t({
                        defaultMessage:
                            "You will be able to export all public data, and (optionally) private data from users who have given their permission.",
                    })}{" "}
                    {$t_jsx(
                        {
                            defaultMessage:
                                "<z-link>Learn more</z-link> about other data export options.",
                        },
                        {
                            "z-link": (chunks) => (
                                <a
                                    class="text-link"
                                    href="/help/export-your-organization"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    {chunks}
                                </a>
                            ),
                        },
                    )}
                </SettingsListIntro>
                <SettingsListIntro>
                    {$t({
                        defaultMessage:
                            "Depending on the size of your organization, an export can take anywhere from seconds to an hour.",
                    })}
                </SettingsListIntro>
                <Show when={status()}>
                    {(message) => <SettingsBanner variant="success">{message()}</SettingsBanner>}
                </Show>
                <Show when={is_admin()}>
                    <div class="data-exports-start">
                        <SettingsButton
                            variant="quiet"
                            on_click={() => {
                                set_show_start(true);
                            }}
                        >
                            {$t({defaultMessage: "Start export"})}
                        </SettingsButton>
                    </div>
                </Show>
            </SettingsSubsection>
            <SettingsSubsection plain>
                <SegmentedTabs
                    class="settings-section-tabs"
                    label={$t({defaultMessage: "Data exports"})}
                    value={tab()}
                    tabs={[
                        {key: "data-exports", label: $t({defaultMessage: "Data exports"})},
                        {
                            key: "export-permissions",
                            label: $t({defaultMessage: "Export permissions"}),
                        },
                    ]}
                    on_change={set_tab}
                />
                <Show when={failure()}>
                    {(message) => <SettingsBanner variant="danger">{message()}</SettingsBanner>}
                </Show>
                <Show when={failure() === undefined || exports() !== undefined}>
                    <Show
                        when={tab() === "data-exports"}
                        fallback={
                            <>
                                <SettingsListHeader
                                    title={$t({defaultMessage: "Export permissions"})}
                                >
                                    <SettingsSelect
                                        label={$t({defaultMessage: "Filter by export permission"})}
                                        value={consent_filter()}
                                        options={[
                                            {
                                                value: "granted",
                                                label: $t({defaultMessage: "Granted"}),
                                            },
                                            {
                                                value: "not-granted",
                                                label: $t({defaultMessage: "Not granted"}),
                                            },
                                        ]}
                                        on_change={(value) => {
                                            set_consent_filter(
                                                value === "not-granted" ? "not-granted" : "granted",
                                            );
                                        }}
                                    />
                                    <SettingsFilterInput
                                        value={consent_text()}
                                        on_input={set_consent_text}
                                        label={$t({defaultMessage: "Filter users"})}
                                    />
                                </SettingsListHeader>
                                <SettingsTable
                                    label={$t({defaultMessage: "Export permissions"})}
                                    columns={[
                                        {
                                            label: $t({defaultMessage: "Name"}),
                                            class: "people-name-column",
                                        },
                                        {label: $t({defaultMessage: "Export permission"})},
                                    ]}
                                    is_loading={exports() === undefined}
                                    filter={`${consent_filter()}:${consent_text()}`}
                                    has_rows={consent_rows().length > 0}
                                    empty_message={$t({
                                        defaultMessage: "No users match your filters.",
                                    })}
                                >
                                    <LazyRows
                                        as="tr"
                                        each={consent_rows()}
                                        row_key={(consent) => consent.user_id}
                                    >
                                        {(consent) => (
                                            <tr class="settings-table-row">
                                                <td class="settings-table-cell people-name-column">
                                                    <SettingsUserPill user_id={consent().user_id} />
                                                </td>
                                                <td class="settings-table-cell">
                                                    {consent().consented
                                                        ? $t({defaultMessage: "Granted"})
                                                        : $t({defaultMessage: "Not granted"})}
                                                </td>
                                            </tr>
                                        )}
                                    </LazyRows>
                                </SettingsTable>
                            </>
                        }
                    >
                        <SettingsListHeader title={$t({defaultMessage: "Data exports"})} />
                        <SettingsTable
                            label={$t({defaultMessage: "Data exports"})}
                            columns={[
                                {
                                    label: $t({defaultMessage: "Requesting user"}),
                                    sort: sort.column("user"),
                                },
                                {label: $t({defaultMessage: "Type"})},
                                {
                                    label: $t({defaultMessage: "Time"}),
                                    sort: sort.column("export_time"),
                                },
                                {label: $t({defaultMessage: "Status"})},
                                {
                                    label: $t({defaultMessage: "Actions"}),
                                    class: "settings-actions-column",
                                },
                            ]}
                            is_loading={exports() === undefined}
                            has_rows={export_rows().length > 0}
                            empty_message={$t({defaultMessage: "There are no exports."})}
                        >
                            <For each={export_rows()} keyed={(realm_export) => realm_export.id}>
                                {(realm_export) => (
                                    <tr class="settings-table-row">
                                        <td class="settings-table-cell">
                                            {user_name(realm_export().acting_user_id)}
                                        </td>
                                        <td class="settings-table-cell settings-table-cell-wrap">
                                            {export_type_description(
                                                normalize_export_type(realm_export().export_type),
                                            )}
                                        </td>
                                        <td class="settings-table-cell settings-table-cell-wrap">
                                            {relative_time_string(realm_export().export_time, now)}
                                        </td>
                                        <td class="settings-table-cell settings-table-cell-wrap">
                                            <ExportStatus realm_export={realm_export()} now={now} />
                                        </td>
                                        <td class="settings-table-cell settings-actions-column">
                                            <Show when={realm_export().export_url !== null}>
                                                <SettingsIconButton
                                                    icon={TrashIcon}
                                                    intent="danger"
                                                    label={$t({defaultMessage: "Delete"})}
                                                    on_click={() => {
                                                        set_delete_id(realm_export().id);
                                                    }}
                                                />
                                            </Show>
                                        </td>
                                    </tr>
                                )}
                            </For>
                        </SettingsTable>
                    </Show>
                </Show>
            </SettingsSubsection>
            <Show when={show_start()}>
                <StartExportDialog
                    consents={consents()}
                    on_started={() => {
                        set_status(
                            $t({defaultMessage: "Export started. Check back in a few minutes."}),
                        );
                        setTimeout(() => {
                            set_status(undefined);
                        }, 4000);
                    }}
                    on_close={() => {
                        set_show_start(false);
                    }}
                />
            </Show>
            <Show when={delete_id()}>
                {(export_id) => (
                    <SettingsDialog
                        title={$t({defaultMessage: "Delete data export?"})}
                        submit_label={$t({defaultMessage: "Delete"})}
                        submit_variant="danger"
                        on_submit={async () => {
                            await delete_export(account, export_id());
                        }}
                        on_close={() => {
                            set_delete_id(undefined);
                        }}
                    >
                        <p>{$t({defaultMessage: "This action cannot be undone."})}</p>
                    </SettingsDialog>
                )}
            </Show>
        </div>
    );
}

function ExportStatus(props: {realm_export: RealmExport; now: Date}): JSX.Element {
    const value = (): RealmExport => props.realm_export;
    return (
        <Show
            when={value().export_url}
            fallback={
                <Show
                    when={value().failed_timestamp}
                    fallback={
                        <Show
                            when={!value().pending}
                            fallback={
                                <span role="status" aria-label={$t({defaultMessage: "Exporting…"})}>
                                    <Spinner class="data-exports-spinner" />
                                </span>
                            }
                        >
                            <Show
                                when={value().deleted_timestamp}
                                fallback={
                                    <Show when={value().export_from_prior_server === true}>
                                        {$t({defaultMessage: "Export from a prior server"})}
                                    </Show>
                                }
                            >
                                {(deleted) => (
                                    <>
                                        {$t(
                                            {defaultMessage: "Deleted: {time}"},
                                            {time: relative_time_string(deleted(), props.now)},
                                        )}
                                    </>
                                )}
                            </Show>
                        </Show>
                    }
                >
                    {(failed) => (
                        <>
                            {$t(
                                {defaultMessage: "Failed: {time}"},
                                {time: relative_time_string(failed(), props.now)},
                            )}
                        </>
                    )}
                </Show>
            }
        >
            {(url) => (
                <a href={url()} download>
                    {$t({defaultMessage: "Complete"})}
                </a>
            )}
        </Show>
    );
}
