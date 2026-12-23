// The user's uploaded files, as zulip/zulip's
// web/src/attachments_ui.ts and
// templates/settings/attachments_settings.hbs (Apache-2.0). The list
// comes from GET /attachments when the section opens, and then
// follows attachment events.

import "./personal_lists.css";
import "../../controls/text_link.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal} from "solid-js";
import * as z from "zod/mini";

import {error_text} from "../../api/error_text.ts";
import {ButtonLink} from "../../controls/button.tsx";
import {$t} from "../../i18n.ts";
import {DownloadIcon, TrashIcon} from "../../icons.tsx";
import {download_file, open_in_new_tab} from "../../links.ts";
import {use_app} from "../../state/app_context.ts";
import {is_organization_admin} from "../../state/permissions.ts";
import {$t_jsx, bold} from "../../t_jsx.tsx";
import {LazyRows} from "../../views/lazy_rows.tsx";
import type {ServerAttachment} from "../api/attachments.ts";
import {delete_attachment, get_attachments} from "../api/attachments.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsListHeader} from "../controls/settings_list_header.tsx";
import {PLAN_TYPE_LIMITED, realm_plan_type} from "../realm_plan.ts";
import {SettingsBanner, SettingsFilterInput} from "../settings_controls.tsx";
import {read_setting} from "../settings_data.ts";
import {SettingsTable} from "../settings_table.tsx";

import {format_settings_date} from "./settings_date.ts";
import {compare_numbers, compare_text, create_table_sort} from "./table_sort.ts";
import type {Attachment} from "./uploaded_files_data.ts";
import {
    bytes_to_size,
    compare_mentioned_in,
    current_attachments,
    mib_to_bytes,
    percentage_used_space,
} from "./uploaded_files_data.ts";

type Loaded =
    | {kind: "loading"}
    | {kind: "failed"; message: string}
    | {kind: "loaded"; attachments: ServerAttachment[]; upload_space_used: number};

function UploadQuotaBanner(props: {upload_space_used: number}): JSX.Element {
    const {state} = use_app();
    const quota = createMemo(() =>
        read_setting(state.settings_data, "realm_upload_quota_mib", z.nullable(z.number())),
    );
    const is_guest = (): boolean => state.users[state.current_user_id]?.is_guest === true;
    const show_upgrade = (): boolean =>
        realm_plan_type(state.settings_data) === PLAN_TYPE_LIMITED && is_organization_admin(state);
    return (
        <Show when={!is_guest() && quota()}>
            {(quota_mib) => (
                <SettingsBanner variant="info">
                    <span class="settings-upload-quota">
                        {$t(
                            {
                                defaultMessage:
                                    "Your organization is using {percent_used}% of your {upload_quota} file storage quota. Upgrade for more space.",
                            },
                            {
                                percent_used: percentage_used_space(
                                    props.upload_space_used,
                                    quota_mib(),
                                ),
                                upload_quota: bytes_to_size(mib_to_bytes(quota_mib()), true),
                            },
                        )}
                        <Show when={show_upgrade()}>
                            <ButtonLink variant="tinted" href="/upgrade/">
                                {$t({defaultMessage: "Upgrade"})}
                            </ButtonLink>
                        </Show>
                    </span>
                </SettingsBanner>
            )}
        </Show>
    );
}

function DeleteAttachmentDialog(props: {
    attachment: Attachment;
    on_close: () => void;
}): JSX.Element {
    const {account} = use_app();
    return (
        <SettingsDialog
            title={$t({defaultMessage: "Delete file?"})}
            submit_label={$t({defaultMessage: "Delete"})}
            submit_variant="danger"
            on_close={props.on_close}
            on_submit={async () => delete_attachment(account, props.attachment.id)}
        >
            <p class="settings-dialog-text">
                {$t_jsx(
                    {
                        defaultMessage:
                            "<strong>{file_name}</strong> will be removed from the messages where it was shared. This action cannot be undone.",
                    },
                    {file_name: props.attachment.name, strong: bold},
                )}
            </p>
        </SettingsDialog>
    );
}

export function UploadedFilesSection(): JSX.Element {
    const {state, actions, account} = use_app();
    const [loaded, set_loaded] = createSignal<Loaded>({kind: "loading"});
    const [filter, set_filter] = createSignal("");
    const [deleting, set_deleting] = createSignal<Attachment | undefined>(undefined);
    const [failure, set_failure] = createSignal<string | undefined>(undefined);
    const sort = create_table_sort<"name" | "create_time" | "mentioned_in" | "size">(
        "create_time",
        "descending",
    );
    const now = new Date();

    void (async () => {
        try {
            const response = await get_attachments(account);
            set_loaded({kind: "loaded", ...response});
        } catch (error) {
            set_loaded({kind: "failed", message: error_text(error)});
        }
    })();

    const failed_message = (): string | undefined => {
        const result = loaded();
        return result.kind === "failed" ? result.message : undefined;
    };
    const current = createMemo(() => {
        const result = loaded();
        return result.kind === "loaded"
            ? current_attachments(state.settings_data, result)
            : undefined;
    });
    const shown_rows = createMemo(() => {
        const query = filter().trim().toLocaleLowerCase();
        const matching = (current()?.attachments ?? []).filter((attachment) =>
            attachment.name.toLocaleLowerCase().includes(query),
        );
        return sort.sort(matching, {
            name: (a, b) => compare_text(a.name, b.name),
            create_time: (a, b) => compare_numbers(a.create_time, b.create_time),
            mentioned_in: compare_mentioned_in,
            size: (a, b) => compare_numbers(a.size, b.size),
        });
    });

    // Files under /user_uploads/ need the API key, so they open from
    // an object URL of the fetched file.
    const open_file = async (attachment: Attachment, download: boolean): Promise<void> => {
        set_failure(undefined);
        try {
            const url = await actions.get_upload_url(`/user_uploads/${attachment.path_id}`);
            if (download) {
                download_file(url, attachment.name);
            } else {
                open_in_new_tab(url);
            }
        } catch {
            set_failure(
                $t({defaultMessage: "Could not fetch {file_name}."}, {file_name: attachment.name}),
            );
        }
    };

    return (
        <div class="settings-personal-list">
            <Show when={current()}>
                {(result) => <UploadQuotaBanner upload_space_used={result().upload_space_used} />}
            </Show>
            <SettingsListHeader title={$t({defaultMessage: "Your uploads"})}>
                <SettingsFilterInput
                    value={filter()}
                    on_input={set_filter}
                    label={$t({defaultMessage: "Filter uploads"})}
                />
            </SettingsListHeader>
            <Show when={failure()}>
                {(message) => <SettingsBanner variant="danger">{message()}</SettingsBanner>}
            </Show>
            <Switch>
                <Match when={loaded().kind === "loading"}>
                    <p class="settings-personal-list-loading">{$t({defaultMessage: "Loading…"})}</p>
                </Match>
                <Match when={failed_message()}>
                    {(message) => (
                        <SettingsBanner variant="danger">
                            {$t({defaultMessage: "Failed: {error}"}, {error: message()})}
                        </SettingsBanner>
                    )}
                </Match>
                <Match when={current()}>
                    {(result) => (
                        <SettingsTable
                            label={$t({defaultMessage: "Your uploads"})}
                            columns={[
                                {label: $t({defaultMessage: "File"}), sort: sort.column("name")},
                                {
                                    label: $t({defaultMessage: "Date uploaded"}),
                                    sort: sort.column("create_time"),
                                },
                                {
                                    label: $t({defaultMessage: "Mentioned in"}),
                                    sort: sort.column("mentioned_in"),
                                },
                                {
                                    label: $t({defaultMessage: "Size"}),
                                    sort: sort.column("size"),
                                    class: "settings-attachment-size-column",
                                },
                                {
                                    label: $t({defaultMessage: "Actions"}),
                                    class: "settings-table-actions-header",
                                },
                            ]}
                            filter={filter()}
                            has_rows={shown_rows().length > 0}
                            empty_message={
                                result().attachments.length === 0
                                    ? $t({defaultMessage: "You have not uploaded any files."})
                                    : $t({
                                          defaultMessage:
                                              "No uploaded files match your current filter.",
                                      })
                            }
                        >
                            <LazyRows
                                as="tr"
                                each={shown_rows()}
                                row_key={(attachment) => attachment.id}
                            >
                                {(attachment) => (
                                    <tr class="settings-table-row">
                                        <td class="settings-table-cell settings-table-cell-wrap settings-attachment-name">
                                            <a
                                                class="text-link"
                                                href={`/user_uploads/${attachment().path_id}`}
                                                data-tooltip={$t({defaultMessage: "View file"})}
                                                onClick={(event) => {
                                                    event.preventDefault();
                                                    void open_file(attachment(), false);
                                                }}
                                            >
                                                {attachment().name}
                                            </a>
                                        </td>
                                        <td class="settings-table-cell">
                                            {format_settings_date(attachment().create_time, now)}
                                        </td>
                                        <td class="settings-table-cell settings-table-cell-wrap">
                                            {/* Phones show an empty cell as none. */}
                                            <Show when={attachment().message_ids.length > 0}>
                                                <span class="settings-attachment-messages">
                                                    <For each={attachment().message_ids}>
                                                        {(message_id) => (
                                                            <a
                                                                class="text-link"
                                                                href={`#narrow/id/${message_id}`}
                                                            >
                                                                #{message_id}
                                                            </a>
                                                        )}
                                                    </For>
                                                </span>
                                            </Show>
                                        </td>
                                        <td class="settings-table-cell settings-attachment-size-column settings-table-cell-wide-only">
                                            {bytes_to_size(attachment().size)}
                                        </td>
                                        <td class="settings-table-cell settings-table-actions-cell">
                                            <div class="settings-table-actions">
                                                <SettingsIconButton
                                                    label={$t({defaultMessage: "Download"})}
                                                    icon={DownloadIcon}
                                                    on_click={() => {
                                                        void open_file(attachment(), true);
                                                    }}
                                                />
                                                <SettingsIconButton
                                                    label={$t({defaultMessage: "Delete"})}
                                                    icon={TrashIcon}
                                                    intent="danger"
                                                    on_click={() => {
                                                        set_deleting(attachment());
                                                    }}
                                                />
                                            </div>
                                        </td>
                                    </tr>
                                )}
                            </LazyRows>
                        </SettingsTable>
                    )}
                </Match>
            </Switch>
            <Show when={deleting()} keyed>
                {(attachment) => (
                    <DeleteAttachmentDialog
                        attachment={attachment}
                        on_close={() => {
                            set_deleting(undefined);
                        }}
                    />
                )}
            </Show>
        </div>
    );
}
