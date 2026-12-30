// The user's uploaded files, as zulip/zulip's
// web/src/attachments_ui.ts and
// templates/settings/attachments_settings.hbs (Apache-2.0). The list
// comes from GET /attachments when the section opens, and then
// follows attachment events.

import "./personal_lists.css";
import "./uploaded_files.css";

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createMemo, createSignal, flush, untrack} from "solid-js";
import * as z from "zod/mini";

import {error_text} from "../../api/error_text.ts";
import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {is_current_user_guest} from "../../state/permissions.ts";
import {LazyRows} from "../../views/lazy_rows.tsx";
import type {ServerAttachment} from "../api/attachments.ts";
import {delete_attachment, get_attachments} from "../api/attachments.ts";
import {SettingsListHeader} from "../controls/settings_list_header.tsx";
import {SettingsBanner, SettingsFilterInput} from "../settings_controls.tsx";
import {read_setting} from "../settings_data.ts";
import {SettingsTable} from "../settings_table.tsx";

import {create_message_lookup} from "./message_lookup.ts";
import {compare_numbers, compare_text, create_table_sort} from "./table_sort.ts";
import {UploadStorage} from "./upload_storage.tsx";
import {DeleteFileRow, UploadedFileRow} from "./uploaded_file_row.tsx";
import type {Attachment} from "./uploaded_files_data.ts";
import {
    current_attachments,
    is_nearly_full,
    mib_to_bytes,
    sort_mentioned_in,
} from "./uploaded_files_data.ts";

type Loaded =
    | {kind: "loading"}
    | {kind: "failed"; message: string}
    | {kind: "loaded"; attachments: ServerAttachment[]; upload_space_used: number};

function UploadedFilesTable(props: {
    attachments: readonly Attachment[];
    filter: string;
    // Whether to start with the largest files, for making room, rather
    // than the newest.
    largest_first: boolean;
    on_deleted: (attachment_id: number) => void;
}): JSX.Element {
    const {state, account, actions} = use_app();
    const lookup = create_message_lookup(state, actions);
    const [asking_id, set_asking_id] = createSignal<number>();
    let is_deleting = false;
    // The order stays as the user opened it, or chose it since.
    const sort = create_table_sort<"name" | "create_time" | "mentioned_in" | "size">(
        untrack(() => (props.largest_first ? "size" : "create_time")),
        "descending",
    );
    const now = new Date();
    let table: HTMLDivElement | undefined;

    const shown_rows = createMemo(() => {
        const query = props.filter.trim().toLocaleLowerCase();
        const matching = props.attachments.filter((attachment) =>
            attachment.name.toLocaleLowerCase().includes(query),
        );
        return sort.sort(matching, {
            name: (a, b) => compare_text(a.name, b.name),
            create_time: (a, b) => compare_numbers(a.create_time, b.create_time),
            mentioned_in: sort_mentioned_in,
            size: (a, b) => compare_numbers(a.size, b.size),
        });
    });

    function focus_in_row(attachment_id: number | undefined, button: string): void {
        flush();
        table
            ?.querySelector<HTMLElement>(
                `[data-attachment-id="${CSS.escape(String(attachment_id))}"] ${button}`,
            )
            ?.focus();
    }

    async function delete_file(attachment_id: number): Promise<void> {
        // Now, as the server's event may take the row before the response.
        const rows = untrack(shown_rows);
        const index = rows.findIndex(({id}) => id === attachment_id);
        const next = rows[index + 1] ?? rows[index - 1];
        is_deleting = true;
        try {
            await delete_attachment(account, attachment_id);
        } finally {
            is_deleting = false;
        }
        // Unless the user went on to something else, such as the filter.
        const active = document.activeElement;
        const has_focus =
            active === null ||
            active === document.body ||
            active.closest(".delete-file-row") !== null;
        props.on_deleted(attachment_id);
        set_asking_id(undefined);
        if (has_focus) {
            focus_in_row(next?.id, ".uploaded-file-delete");
        }
    }

    return (
        <div
            ref={(element) => {
                table = element;
            }}
        >
            <SettingsTable
                label={$t({defaultMessage: "Your uploads"})}
                columns={[
                    {
                        label: $t({defaultMessage: "File"}),
                        sort: sort.column("name"),
                        class: "uploaded-files-name-column",
                    },
                    {
                        label: $t({defaultMessage: "Conversation"}),
                        sort: sort.column("mentioned_in"),
                    },
                    {
                        label: $t({defaultMessage: "Added"}),
                        sort: sort.column("create_time"),
                        class: "uploaded-files-date-column",
                    },
                    {
                        label: $t({defaultMessage: "Size"}),
                        sort: sort.column("size"),
                        class: "uploaded-files-size-column",
                    },
                    {
                        label: (
                            <span class="visually-hidden">{$t({defaultMessage: "Actions"})}</span>
                        ),
                        class: "uploaded-files-actions-column",
                    },
                ]}
                filter={props.filter}
                has_rows={shown_rows().length > 0}
                empty_message={
                    props.attachments.length === 0
                        ? $t({defaultMessage: "You have not uploaded any files."})
                        : $t({defaultMessage: "No uploaded files match your current filter."})
                }
            >
                <LazyRows as="tr" each={shown_rows()} row_key={(attachment) => attachment.id}>
                    {(attachment) => (
                        <Show
                            when={asking_id() === attachment().id}
                            fallback={
                                <UploadedFileRow
                                    attachment={attachment()}
                                    now={now}
                                    lookup={lookup}
                                    on_delete={() => {
                                        // The open question still has to tell
                                        // whether it worked.
                                        if (is_deleting) {
                                            return;
                                        }
                                        const {id} = attachment();
                                        set_asking_id(id);
                                        // What cannot be undone does not
                                        // start at the button that does it.
                                        focus_in_row(id, ".delete-file-keep");
                                    }}
                                />
                            }
                        >
                            <DeleteFileRow
                                attachment={attachment()}
                                lookup={lookup}
                                on_keep={() => {
                                    const {id} = attachment();
                                    set_asking_id(undefined);
                                    focus_in_row(id, ".uploaded-file-delete");
                                }}
                                on_delete={async () => delete_file(attachment().id)}
                            />
                        </Show>
                    )}
                </LazyRows>
            </SettingsTable>
        </div>
    );
}

export function UploadedFilesSection(): JSX.Element {
    const {state, account} = use_app();
    const [loaded, set_loaded] = createSignal<Loaded>({kind: "loading"});
    const [filter, set_filter] = createSignal("");
    // Those deleted here, until the server's events tell of it.
    const [deleted_ids, set_deleted_ids] = createSignal<ReadonlySet<number>>(new Set());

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
        if (result.kind !== "loaded") {
            return undefined;
        }
        const {attachments, upload_space_used} = current_attachments(state.settings_data, result);
        return {
            attachments: attachments.filter(({id}) => !deleted_ids().has(id)),
            upload_space_used,
        };
    });
    // In bytes, or null for an organization without a limit.
    const quota = createMemo(() => {
        const quota_mib = read_setting(
            state.settings_data,
            "realm_upload_quota_mib",
            z.nullable(z.number()),
        );
        return typeof quota_mib === "number" ? mib_to_bytes(quota_mib) : null;
    });

    return (
        <div class="settings-personal-list uploaded-files">
            <Show when={!is_current_user_guest(state) && current()}>
                {(result) => (
                    <UploadStorage
                        space_used={result().upload_space_used}
                        own_space_used={result().attachments.reduce((sum, {size}) => sum + size, 0)}
                        quota={quota()}
                    />
                )}
            </Show>
            <SettingsListHeader title={$t({defaultMessage: "Your uploads"})}>
                <SettingsFilterInput
                    value={filter()}
                    on_input={set_filter}
                    label={$t({defaultMessage: "Filter uploads"})}
                />
            </SettingsListHeader>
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
                        <UploadedFilesTable
                            attachments={result().attachments}
                            filter={filter()}
                            largest_first={
                                !is_current_user_guest(state) &&
                                is_nearly_full(result().upload_space_used, quota() ?? Infinity)
                            }
                            on_deleted={(attachment_id) => {
                                set_deleted_ids((ids) => new Set([...ids, attachment_id]));
                            }}
                        />
                    )}
                </Match>
            </Switch>
        </div>
    );
}
