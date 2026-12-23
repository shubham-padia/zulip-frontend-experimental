// Organization settings: Channel folders, as zulip/zulip's
// settings_folders.ts, channel_folders_ui.ts and
// admin_channel_folders.hbs (Apache-2.0). Administrators create,
// edit, reorder and delete (archive) folders, and move channels in
// and out of them; everyone else may view a folder's details.

import "./org_lists.css";
import "./channel_folders.css";
import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal} from "solid-js";

import {create_row_reorder} from "../../controls/row_reorder.tsx";
import {$t} from "../../i18n.ts";
import {FolderCogIcon, PreviewIcon, TrashIcon} from "../../icons.tsx";
import {RenderedContent} from "../../rendered_markdown/rendered_content.tsx";
import {use_app} from "../../state/app_context.ts";
import {is_organization_admin} from "../../state/permissions.ts";
import {strcmp} from "../../util.ts";
import type {ChannelFolderSettings} from "../api/channel_folders.ts";
import {
    channel_folder_order_feature_level,
    read_channel_folders,
    reorder_channel_folders,
} from "../api/channel_folders.ts";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsAddButton, SettingsListHeader} from "../controls/settings_list_header.tsx";
import {SaveStatusIndicator, create_save_status} from "../save_status.tsx";
import {SettingsEmptyState} from "../settings_controls.tsx";
import {SettingsTable} from "../settings_table.tsx";

import {
    CreateFolderDialog,
    DeleteFolderDialog,
    ManageFolderDialog,
} from "./channel_folder_dialogs.tsx";
import {AdminOnlyBanner} from "./realm_section_shared.tsx";

function FolderDescription(props: {folder: ChannelFolderSettings}): JSX.Element {
    return (
        <RenderedContent
            message={{
                content: props.folder.rendered_description,
                is_stream_wildcard_mentioned: false,
                is_topic_wildcard_mentioned: false,
            }}
            class="channel-folder-description"
        />
    );
}

type DialogState =
    {kind: "create"} | {kind: "manage"; folder_id: number} | {kind: "delete"; folder_id: number};

export function ChannelFoldersSection(): JSX.Element {
    const {state, account} = use_app();
    const [dialog, set_dialog] = createSignal<DialogState | undefined>(undefined);
    const order_status = create_save_status();
    const all_folders = createMemo(() => read_channel_folders(state.settings_data));
    const folders = createMemo(() => (all_folders() ?? []).filter((folder) => !folder.is_archived));
    const is_admin = (): boolean => is_organization_admin(state);
    const can_reorder = (): boolean =>
        is_admin() && state.realm.zulip_feature_level >= channel_folder_order_feature_level;
    const folder_by_id = (folder_id: number): ChannelFolderSettings | undefined =>
        all_folders()?.find((folder) => folder.id === folder_id);

    const reorder = create_row_reorder({
        ids: () => folders().map((folder) => folder.id),
        async on_reorder(ids) {
            // As the web app, archived folders go last, by name.
            const archived = (all_folders() ?? [])
                .filter((folder) => folder.is_archived)
                .toSorted((a, b) => strcmp(a.name.toLowerCase(), b.name.toLowerCase()))
                .map((folder) => folder.id);
            return order_status.run(async () => {
                await reorder_channel_folders(account, [...ids, ...archived]);
            });
        },
    });

    const rows = createMemo(() =>
        reorder.order().flatMap((folder_id) => {
            const folder = folders().find((item) => item.id === folder_id);
            return folder === undefined ? [] : [folder];
        }),
    );

    return (
        <div>
            <Show
                when={all_folders() !== undefined}
                fallback={
                    <SettingsEmptyState>
                        {$t({defaultMessage: "This server does not support channel folders."})}
                    </SettingsEmptyState>
                }
            >
                <AdminOnlyBanner />
                <SettingsListHeader title={$t({defaultMessage: "Channel folders"})}>
                    <SaveStatusIndicator status={order_status.status()} />
                    <Show when={is_admin()}>
                        <SettingsAddButton
                            text={$t({defaultMessage: "Add a new channel folder"})}
                            on_click={() => {
                                set_dialog({kind: "create"});
                            }}
                        />
                    </Show>
                </SettingsListHeader>
                <SettingsTable
                    label={$t({defaultMessage: "Channel folders"})}
                    columns={[
                        {label: $t({defaultMessage: "Name"})},
                        {label: $t({defaultMessage: "Description"})},
                        {
                            label: $t({defaultMessage: "Actions"}),
                            class: "settings-table-actions-column",
                        },
                    ]}
                    has_rows={rows().length > 0}
                    empty_message={$t({defaultMessage: "No channel folders configured."})}
                >
                    <For each={rows()} keyed={(folder) => folder.id}>
                        {(folder) => (
                            <tr
                                class={[
                                    "settings-table-row",
                                    {
                                        "settings-table-row-dragged":
                                            reorder.dragged() === folder().id,
                                    },
                                ]}
                                data-channel-folder-id={folder().id}
                                {...(can_reorder() ? reorder.row_props(folder().id) : {})}
                            >
                                <td class="settings-table-cell settings-table-cell-wrap">
                                    <span dir="auto" class="channel-folder-name">
                                        <Show when={can_reorder()}>
                                            <reorder.Handle
                                                id={folder().id}
                                                label={$t({defaultMessage: "Move channel folder"})}
                                            />
                                        </Show>
                                        {folder().name}
                                    </span>
                                </td>
                                <td class="settings-table-cell settings-table-cell-wrap settings-table-cell-line">
                                    <FolderDescription folder={folder()} />
                                </td>
                                <td class="settings-table-cell settings-table-actions-cell">
                                    <div class="settings-table-actions">
                                        <Show
                                            when={is_admin()}
                                            fallback={
                                                <SettingsIconButton
                                                    label={$t({defaultMessage: "View details"})}
                                                    icon={PreviewIcon}
                                                    on_click={() => {
                                                        set_dialog({
                                                            kind: "manage",
                                                            folder_id: folder().id,
                                                        });
                                                    }}
                                                />
                                            }
                                        >
                                            <SettingsIconButton
                                                label={$t({defaultMessage: "Manage folder"})}
                                                icon={FolderCogIcon}
                                                class="org-list-edit-button"
                                                on_click={() => {
                                                    set_dialog({
                                                        kind: "manage",
                                                        folder_id: folder().id,
                                                    });
                                                }}
                                            />
                                            <SettingsIconButton
                                                label={$t({defaultMessage: "Delete"})}
                                                icon={TrashIcon}
                                                intent="danger"
                                                on_click={() => {
                                                    set_dialog({
                                                        kind: "delete",
                                                        folder_id: folder().id,
                                                    });
                                                }}
                                            />
                                        </Show>
                                    </div>
                                </td>
                            </tr>
                        )}
                    </For>
                </SettingsTable>
            </Show>
            <Switch>
                <Match when={dialog()?.kind === "create"}>
                    <CreateFolderDialog
                        on_close={() => {
                            set_dialog(undefined);
                        }}
                    />
                </Match>
                <Match
                    when={(() => {
                        const current = dialog();
                        return current?.kind === "manage"
                            ? folder_by_id(current.folder_id)
                            : undefined;
                    })()}
                >
                    {(folder) => (
                        <ManageFolderDialog
                            folder={folder()}
                            on_close={() => {
                                set_dialog(undefined);
                            }}
                        />
                    )}
                </Match>
                <Match
                    when={(() => {
                        const current = dialog();
                        return current?.kind === "delete" ? current.folder_id : undefined;
                    })()}
                >
                    {(folder_id) => (
                        <DeleteFolderDialog
                            folder_id={folder_id()}
                            on_close={() => {
                                set_dialog(undefined);
                            }}
                        />
                    )}
                </Match>
            </Switch>
        </div>
    );
}
