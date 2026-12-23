// Organization settings: Channel folders, as zulip/zulip's
// settings_folders.ts, channel_folders_ui.ts and
// admin_channel_folders.hbs (Apache-2.0). Administrators create,
// edit, reorder and delete (archive) folders, and move channels in
// and out of them; everyone else may view a folder's details.

import "./org_lists.css";
import "./channel_folders.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal, createUniqueId} from "solid-js";
import * as z from "zod/mini";

import {UserError} from "../../api/error_text.ts";
import {ChannelTile} from "../../channels/channel_tile.tsx";
import {create_row_reorder} from "../../controls/row_reorder.tsx";
import {create_form_value} from "../../forms/form_value.ts";
import {$t} from "../../i18n.ts";
import {CloseIcon, FolderCogIcon, PlusIcon, PreviewIcon, TrashIcon} from "../../icons.tsx";
import {CardButton} from "../../popovers/card_button.tsx";
import {RenderedContent} from "../../rendered_markdown/rendered_content.tsx";
import {use_app} from "../../state/app_context.ts";
import {is_organization_admin} from "../../state/permissions.ts";
import type {ChannelFolderSettings} from "../api/channel_folders.ts";
import {
    channel_folder_order_feature_level,
    create_channel_folder,
    read_channel_folders,
    reorder_channel_folders,
    update_channel_folder,
} from "../api/channel_folders.ts";
import {read_channels, set_channel_folder} from "../api/channels.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsListHeader} from "../controls/settings_list_header.tsx";
import {SaveStatusIndicator, create_save_status, error_message} from "../save_status.tsx";
import {
    SettingsButton,
    SettingsEmptyState,
    SettingsFilterInput,
    SettingsSelect,
    SettingsTextInput,
    SettingsTextarea,
} from "../settings_controls.tsx";
import {read_setting} from "../settings_data.ts";
import {SettingsTable} from "../settings_table.tsx";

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

// The server's limits, as the register response gives them, from
// feature level 410; before, the same numbers applied.
function use_folder_limits(): {name: () => number; description: () => number} {
    const {state} = use_app();
    return {
        name: () =>
            read_setting(state.settings_data, "max_channel_folder_name_length", z.number()) ?? 60,
        description: () =>
            read_setting(
                state.settings_data,
                "max_channel_folder_description_length",
                z.number(),
            ) ?? 1024,
    };
}

// Also offered beside a channel's folder in its settings, which then
// picks the new folder.
export function CreateFolderDialog(props: {
    on_close: () => void;
    on_created?: (folder_id: number) => void;
}): JSX.Element {
    const {account} = use_app();
    const id = createUniqueId();
    const limits = use_folder_limits();
    const [name, set_name] = createSignal("");
    const [description, set_description] = createSignal("");
    return (
        <SettingsDialog
            title={$t({defaultMessage: "Create channel folder"})}
            submit_label={$t({defaultMessage: "Create"})}
            on_submit={async () => {
                const folder_id = await create_channel_folder(account, {
                    name: name().trim(),
                    description: description().trim(),
                });
                props.on_created?.(folder_id);
            }}
            on_close={props.on_close}
        >
            <label class="org-list-dialog-label" for={`${id}-name`}>
                {$t({defaultMessage: "Channel folder name"})}
            </label>
            <SettingsTextInput
                id={`${id}-name`}
                class="org-list-dialog-input"
                value={name()}
                maxlength={limits.name()}
                on_input={set_name}
            />
            <label class="org-list-dialog-label" for={`${id}-description`}>
                {$t({defaultMessage: "Description"})}
            </label>
            <SettingsTextarea
                id={`${id}-description`}
                class="org-list-dialog-input"
                value={description()}
                maxlength={limits.description()}
                on_input={set_description}
            />
        </SettingsDialog>
    );
}

type FolderBanner = {kind: "success" | "failed"; message: string};

export function ManageFolderDialog(props: {
    folder: ChannelFolderSettings;
    on_close: () => void;
}): JSX.Element {
    const {state, account} = use_app();
    const id = createUniqueId();
    const limits = use_folder_limits();
    const can_manage = (): boolean => is_organization_admin(state);
    const [name, set_name] = create_form_value(() => props.folder.name);
    const [description, set_description] = create_form_value(() => props.folder.description);
    const [filter, set_filter] = createSignal("");
    const [channel_to_add, set_channel_to_add] = createSignal("");
    const [busy_channel, set_busy_channel] = createSignal<number | undefined>(undefined);
    const [banner, set_banner] = createSignal<FolderBanner | undefined>(undefined);
    let banner_timer: ReturnType<typeof setTimeout> | undefined;

    const show_banner = (value: FolderBanner): void => {
        clearTimeout(banner_timer);
        set_banner(value);
        // As the web app, the note goes after a moment.
        banner_timer = setTimeout(() => {
            set_banner(undefined);
        }, 1200);
    };

    const channels = createMemo(() => read_channels(state.settings_data));
    const channels_in_folder = createMemo(() =>
        channels().filter((channel) => channel.folder_id === props.folder.id),
    );
    const shown_channels = createMemo(() => {
        const query = filter().trim().toLocaleLowerCase();
        return channels_in_folder().filter((channel) =>
            channel.name.toLocaleLowerCase().includes(query),
        );
    });
    // As the web app: channels in other folders or none, archived
    // ones last.
    const candidates = createMemo(() =>
        channels()
            .filter((channel) => channel.folder_id !== props.folder.id)
            .toSorted((a, b) => Number(a.is_archived === true) - Number(b.is_archived === true)),
    );

    const move_channel = async (
        stream_id: number,
        folder_id: number | null,
        success: string,
        failure: (error: string) => string,
    ): Promise<boolean> => {
        set_busy_channel(stream_id);
        try {
            await set_channel_folder(account, stream_id, folder_id);
            show_banner({kind: "success", message: success});
            return true;
        } catch (error) {
            show_banner({kind: "failed", message: failure(error_message(error))});
            return false;
        } finally {
            set_busy_channel(undefined);
        }
    };

    const unchanged = (): boolean =>
        name().trim() === props.folder.name && description().trim() === props.folder.description;

    return (
        <SettingsDialog
            title={
                can_manage()
                    ? $t({defaultMessage: "Manage channel folder"})
                    : $t({defaultMessage: "Channel folder details"})
            }
            submit_label={$t({defaultMessage: "Save changes"})}
            submit_disabled={unchanged()}
            hide_submit={!can_manage()}
            on_submit={async () => {
                await update_channel_folder(account, props.folder.id, {
                    name: name().trim(),
                    description: description().trim(),
                });
            }}
            on_close={props.on_close}
        >
            <Show when={banner()}>
                {(current) => (
                    <p
                        class={["channel-folder-banner", `channel-folder-banner-${current().kind}`]}
                        role="status"
                    >
                        {current().message}
                    </p>
                )}
            </Show>
            <label class="org-list-dialog-label" for={`${id}-name`}>
                {$t({defaultMessage: "Channel folder name"})}
            </label>
            <SettingsTextInput
                id={`${id}-name`}
                class="org-list-dialog-input"
                value={name()}
                disabled={!can_manage()}
                maxlength={limits.name()}
                on_input={set_name}
            />
            <label class="org-list-dialog-label" for={`${id}-description`}>
                {$t({defaultMessage: "Description"})}
            </label>
            <SettingsTextarea
                id={`${id}-description`}
                class="org-list-dialog-input"
                value={description()}
                disabled={!can_manage()}
                maxlength={limits.description()}
                on_input={set_description}
            />
            <h3 class="channel-folder-dialog-heading">{$t({defaultMessage: "Channels"})}</h3>
            <SettingsFilterInput
                value={filter()}
                on_input={set_filter}
                label={$t({defaultMessage: "Filter channels"})}
            />
            <ul class="channel-folder-channel-list">
                <For
                    each={shown_channels()}
                    fallback={
                        <li class="channel-folder-channel-empty">
                            <SettingsEmptyState>
                                {channels_in_folder().length === 0
                                    ? $t({defaultMessage: "No channel in channel folder."})
                                    : $t({defaultMessage: "No matching channels."})}
                            </SettingsEmptyState>
                        </li>
                    }
                >
                    {(channel) => (
                        <li class="channel-folder-channel" data-stream-id={channel.stream_id}>
                            <CardButton
                                class="channel-folder-channel-name"
                                card={{kind: "channel_card", channel_id: channel.stream_id}}
                            >
                                <ChannelTile channel={channel} class="org-list-channel-tile" />
                                <span dir="auto" class="channel-folder-channel-name-text">
                                    {channel.name}
                                </span>
                            </CardButton>
                            <Show when={can_manage()}>
                                <SettingsIconButton
                                    label={$t({defaultMessage: "Remove channel"})}
                                    icon={CloseIcon}
                                    intent="danger"
                                    disabled={busy_channel() === channel.stream_id}
                                    on_click={() => {
                                        void move_channel(
                                            channel.stream_id,
                                            null,
                                            $t({defaultMessage: "Channel removed!"}),
                                            (error) =>
                                                $t(
                                                    {
                                                        defaultMessage:
                                                            "Failed removing channel from the folder: {error}",
                                                    },
                                                    {error},
                                                ),
                                        );
                                    }}
                                />
                            </Show>
                        </li>
                    )}
                </For>
            </ul>
            <Show when={can_manage()}>
                <h3 class="channel-folder-dialog-heading">
                    {$t({defaultMessage: "Add a channel"})}
                </h3>
                <div class="channel-folder-add-channel">
                    <SettingsSelect
                        class="channel-folder-add-select"
                        label={$t({defaultMessage: "Select a channel"})}
                        value={channel_to_add()}
                        options={[
                            {
                                value: "",
                                label:
                                    candidates().length === 0
                                        ? $t({defaultMessage: "No channels to add"})
                                        : $t({defaultMessage: "Select a channel"}),
                            },
                            ...candidates().map((channel) => ({
                                value: String(channel.stream_id),
                                label: channel.name,
                            })),
                        ]}
                        on_change={set_channel_to_add}
                    />
                    <SettingsButton
                        variant="quiet"
                        disabled={channel_to_add() === "" || busy_channel() !== undefined}
                        on_click={() => {
                            void (async () => {
                                const added = await move_channel(
                                    Number(channel_to_add()),
                                    props.folder.id,
                                    $t({defaultMessage: "Channel added!"}),
                                    (error) =>
                                        $t(
                                            {
                                                defaultMessage:
                                                    "Failed adding channel to the folder: {error}",
                                            },
                                            {error},
                                        ),
                                );
                                if (added) {
                                    set_channel_to_add("");
                                }
                            })();
                        }}
                    >
                        {$t({defaultMessage: "Add"})}
                    </SettingsButton>
                </div>
            </Show>
        </SettingsDialog>
    );
}

export function DeleteFolderDialog(props: {
    folder_id: number;
    on_deleted?: () => void;
    on_close: () => void;
}): JSX.Element {
    const {state, account} = use_app();
    const archive_folder = async (): Promise<void> => {
        const {folder_id} = props;
        // As the web app, channels leave the folder first.
        const channel_ids = read_channels(state.settings_data)
            .filter((channel) => channel.folder_id === folder_id)
            .map((channel) => channel.stream_id);
        try {
            await Promise.all(
                channel_ids.map(async (stream_id) => {
                    await set_channel_folder(account, stream_id, null);
                }),
            );
        } catch (error) {
            throw new UserError(
                $t(
                    {
                        defaultMessage:
                            "Failed removing one or more channels from the folder: {error}",
                    },
                    {error: error_message(error)},
                ),
            );
        }
        await update_channel_folder(account, folder_id, {is_archived: true});
    };

    return (
        <SettingsDialog
            title={$t({defaultMessage: "Delete channel folder?"})}
            submit_label={$t({defaultMessage: "Confirm"})}
            submit_variant="danger"
            on_submit={async () => {
                await archive_folder();
                props.on_deleted?.();
            }}
            on_close={props.on_close}
        >
            <p class="org-list-dialog-text">
                {$t({defaultMessage: "Channels in this folder will become uncategorized."})}{" "}
                {$t({defaultMessage: "This action cannot be undone."})}
            </p>
        </SettingsDialog>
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
        on_reorder(ids) {
            // As the web app, archived folders go last, by name.
            const archived = (all_folders() ?? [])
                .filter((folder) => folder.is_archived)
                .toSorted((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
                .map((folder) => folder.id);
            void order_status.run(async () => {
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
                        <SettingsButton
                            variant="quiet"
                            icon={<PlusIcon class="settings-button-icon" />}
                            on_click={() => {
                                set_dialog({kind: "create"});
                            }}
                        >
                            {$t({defaultMessage: "Add a new channel folder"})}
                        </SettingsButton>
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
