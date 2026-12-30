// Organization settings: Channel folders, as zulip/zulip's
// settings_folders.ts, channel_folders_ui.ts and
// admin_channel_folders.hbs (Apache-2.0). The folders are at the left
// in their order, and what is in the chosen one is beside them.
// Administrators create, edit, reorder and delete (archive) folders,
// and move channels in and out of them, also by dragging a channel onto
// a folder; everyone else may look.

import "./channel_folders.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal} from "solid-js";
import * as z from "zod/mini";

import {create_row_reorder} from "../../controls/row_reorder.tsx";
import {$t, intl} from "../../i18n.ts";
import {FolderIcon, PlusIcon} from "../../icons.tsx";
import {RenderedContent} from "../../rendered_markdown/rendered_content.tsx";
import {use_app} from "../../state/app_context.ts";
import {get_channel_folders} from "../../state/channel_folders.ts";
import {is_organization_admin} from "../../state/permissions.ts";
import type {ChannelFolder} from "../../state/types.ts";
import {strcmp} from "../../util.ts";
import {EmptyState} from "../../views/empty_state.tsx";
import {NextStepButton} from "../../views/next_steps.tsx";
import {
    channel_folder_order_feature_level,
    channel_folders_feature_level,
    reorder_channel_folders,
    update_channel_folder,
} from "../api/channel_folders.ts";
import {channels_by_name} from "../api/channels.ts";
import {SaveDiscardButtons, create_pending_changes} from "../pending_changes.tsx";
import {SaveStatusIndicator, create_save_status, order_failure} from "../save_status.tsx";
import {SettingsButton, SettingsEmptyState, SettingsSubsection} from "../settings_controls.tsx";

import {CreateFolderDialog, DeleteFolderDialog, FolderFields} from "./channel_folder_dialogs.tsx";
import type {ChannelMoves} from "./folder_channels.tsx";
import {
    FolderChannels,
    create_channel_moves,
    get_channels_without_folder,
} from "./folder_channels.tsx";
import {AdminOnlyBanner} from "./realm_section_shared.tsx";

// The note on channels in no folder names this many.
const MAX_NAMED_CHANNELS = 5;

// The name and the description, which wait for "Save changes", also
// while the user looks at another folder.
function FolderDetails(props: {folder: ChannelFolder}): JSX.Element {
    const {account} = use_app();
    const pending = createMemo(() => create_pending_changes(`channel_folder_${props.folder.id}`));
    const name = (): string => pending().value("name", () => props.folder.name, z.string());
    const description = (): string =>
        pending().value("description", () => props.folder.description, z.string());
    return (
        <SettingsSubsection plain class="channel-folder-details">
            <FolderFields
                name={name()}
                description={description()}
                on_name={(value) => {
                    pending().set("name", value, props.folder.name);
                }}
                on_description={(value) => {
                    pending().set("description", value, props.folder.description);
                }}
            />
            <div class="channel-folder-save">
                <SaveDiscardButtons
                    pending={pending()}
                    save_disabled={name().trim() === ""}
                    on_save={async () => {
                        await update_channel_folder(account, props.folder.id, {
                            name: name().trim(),
                            description: description().trim(),
                        });
                    }}
                />
            </div>
        </SettingsSubsection>
    );
}

function FolderPanel(props: {
    folder: ChannelFolder;
    moves: ChannelMoves;
    on_drag_channel: (channel_id: number | undefined) => void;
    on_delete: () => void;
}): JSX.Element {
    const {state} = use_app();
    const can_manage = (): boolean => is_organization_admin(state);
    return (
        <>
            <Show
                when={can_manage()}
                fallback={
                    <>
                        <h2 dir="auto" class="channel-folder-title">
                            {props.folder.name}
                        </h2>
                        <RenderedContent
                            message={{
                                content: props.folder.rendered_description,
                                is_stream_wildcard_mentioned: false,
                                is_topic_wildcard_mentioned: false,
                            }}
                            class="channel-folder-description"
                        />
                    </>
                }
            >
                <FolderDetails folder={props.folder} />
            </Show>
            <FolderChannels
                folder_id={props.folder.id}
                moves={props.moves}
                {...(can_manage() && {
                    drag_props: (channel_id: number) => ({
                        draggable: "true" as const,
                        onDragStart(event) {
                            event.dataTransfer?.setData("text/plain", String(channel_id));
                            props.on_drag_channel(channel_id);
                        },
                        onDragEnd() {
                            props.on_drag_channel(undefined);
                        },
                    }),
                })}
            />
            <Show when={can_manage()}>
                <div class="channel-folder-footer">
                    <SettingsButton variant="danger" on_click={props.on_delete}>
                        {$t({defaultMessage: "Delete folder"})}
                    </SettingsButton>
                    <SaveStatusIndicator status={props.moves.status()} />
                </div>
            </Show>
        </>
    );
}

// Which channels are in no folder.
function ChannelsWithoutFolderNote(): JSX.Element {
    const {state} = use_app();
    const names = createMemo(() =>
        get_channels_without_folder(channels_by_name(state)).map((channel) => channel.name),
    );
    const text = (): string =>
        names().length > MAX_NAMED_CHANNELS
            ? $t(
                  {
                      defaultMessage:
                          "In no folder: {names} and {count, plural, one {{count} more} other {{count} more}}",
                  },
                  {
                      names: names().slice(0, MAX_NAMED_CHANNELS).join(", "),
                      count: names().length - MAX_NAMED_CHANNELS,
                  },
              )
            : $t({defaultMessage: "In no folder: {names}"}, {names: intl.formatList(names())});
    return (
        <Show when={names().length > 0}>
            <p class="channel-folder-note">{text()}</p>
        </Show>
    );
}

type DialogState = {kind: "create"} | {kind: "delete"; folder_id: number};

export function ChannelFoldersSection(): JSX.Element {
    const {state, account} = use_app();
    const [dialog, set_dialog] = createSignal<DialogState | undefined>(undefined);
    const [chosen_id, set_chosen_id] = createSignal<number | undefined>(undefined);
    const [dragged_channel, set_dragged_channel] = createSignal<number | undefined>(undefined);
    // The folder a dragged channel is over.
    const [target_id, set_target_id] = createSignal<number | undefined>(undefined);
    let list: HTMLUListElement | undefined;
    const order_status = create_save_status();
    const moves = create_channel_moves();
    const folders = createMemo(() => get_channel_folders(state));
    const is_admin = (): boolean => is_organization_admin(state);
    const can_reorder = (): boolean =>
        is_admin() && state.realm.zulip_feature_level >= channel_folder_order_feature_level;
    // The first one, until the user chooses, and after the one that is
    // shown is deleted. It stays shown when the order changes, as someone
    // may be writing in it.
    const shown_folder = createMemo<ChannelFolder | undefined>((previous) => {
        const find = (id: number | undefined): ChannelFolder | undefined =>
            folders().find((folder) => folder.id === id);
        return find(chosen_id()) ?? find(previous?.id) ?? folders()[0];
    });
    const channel_counts = createMemo(() => {
        const counts = new Map<number, number>();
        for (const {folder_id} of channels_by_name(state)) {
            if (folder_id !== null) {
                counts.set(folder_id, (counts.get(folder_id) ?? 0) + 1);
            }
        }
        return counts;
    });

    const reorder = create_row_reorder({
        ids: () => folders().map((folder) => folder.id),
        is_horizontal: () =>
            list !== undefined && getComputedStyle(list).flexDirection.startsWith("row"),
        async on_reorder(ids) {
            // As the web app, archived folders go last, by name.
            const archived = Object.values(state.channel_folders)
                .filter((folder) => folder.is_archived)
                .toSorted((a, b) => strcmp(a.name.toLowerCase(), b.name.toLowerCase()))
                .map((folder) => folder.id);
            return order_status.run(async () => {
                await reorder_channel_folders(account, [...ids, ...archived]);
            }, order_failure);
        },
    });

    const rows = createMemo(() =>
        reorder.order().flatMap((folder_id) => {
            const folder = folders().find((item) => item.id === folder_id);
            return folder === undefined ? [] : [folder];
        }),
    );

    // A channel moves into the folder it is dropped on. A folder that is
    // dragged itself goes to that place in the order.
    function drop_props(
        folder_id: number,
    ): Pick<
        JSX.HTMLAttributes<HTMLElement>,
        "draggable" | "onDragStart" | "onDragEnd" | "onDragOver" | "onDragLeave" | "onDrop"
    > & {"data-movable-row": string} {
        const row_props = reorder.row_props(folder_id);
        return {
            ...(can_reorder() && reorder.drag_props(folder_id)),
            "data-movable-row": row_props["data-movable-row"],
            onDragOver(event) {
                if (dragged_channel() === undefined) {
                    row_props.onDragOver(event);
                    return;
                }
                if (folder_id !== shown_folder()?.id) {
                    event.preventDefault();
                    set_target_id(folder_id);
                }
            },
            onDragLeave() {
                set_target_id((current) => (current === folder_id ? undefined : current));
            },
            onDrop(event) {
                const channel_id = dragged_channel();
                if (channel_id === undefined) {
                    return;
                }
                event.preventDefault();
                set_dragged_channel(undefined);
                set_target_id(undefined);
                void moves.move(channel_id, folder_id);
            },
        };
    }

    return (
        <div>
            <Show
                when={state.realm.zulip_feature_level >= channel_folders_feature_level}
                fallback={
                    <SettingsEmptyState>
                        {$t({defaultMessage: "This server does not support channel folders."})}
                    </SettingsEmptyState>
                }
            >
                <AdminOnlyBanner />
                <Show
                    when={shown_folder()}
                    fallback={
                        <EmptyState
                            icon={FolderIcon}
                            title={$t({defaultMessage: "No channel folders configured."})}
                            description={$t({
                                defaultMessage:
                                    "Folders group channels in everyone's left sidebar.",
                            })}
                        >
                            <Show when={is_admin()}>
                                <NextStepButton
                                    icon={PlusIcon}
                                    on_click={() => {
                                        set_dialog({kind: "create"});
                                    }}
                                >
                                    {$t({defaultMessage: "Add a new channel folder"})}
                                </NextStepButton>
                            </Show>
                        </EmptyState>
                    }
                >
                    {(folder) => (
                        <div class="channel-folder-editor">
                            <div class="channel-folder-list-column">
                                <ul
                                    ref={(element) => {
                                        list = element;
                                    }}
                                    class="channel-folder-list"
                                    aria-label={$t({defaultMessage: "Channel folders"})}
                                >
                                    <For each={rows()} keyed={(row) => row.id}>
                                        {(row) => (
                                            <li
                                                class={[
                                                    "channel-folder-row",
                                                    {
                                                        "channel-folder-row-current":
                                                            row().id === folder().id,
                                                        "channel-folder-row-target":
                                                            target_id() === row().id,
                                                    },
                                                ]}
                                                data-channel-folder-id={row().id}
                                                {...(is_admin() ? drop_props(row().id) : {})}
                                            >
                                                <button
                                                    type="button"
                                                    class="channel-folder-button"
                                                    aria-current={
                                                        row().id === folder().id
                                                            ? "true"
                                                            : undefined
                                                    }
                                                    onClick={() => {
                                                        set_chosen_id(row().id);
                                                    }}
                                                >
                                                    <FolderIcon class="channel-folder-icon" />
                                                    <span dir="auto" class="channel-folder-name">
                                                        {row().name}
                                                    </span>
                                                    <span class="channel-folder-count">
                                                        {channel_counts().get(row().id) ?? 0}
                                                    </span>
                                                </button>
                                                <Show when={can_reorder()}>
                                                    <reorder.Handle
                                                        id={row().id}
                                                        label={$t(
                                                            {defaultMessage: "Move {name}"},
                                                            {name: row().name},
                                                        )}
                                                    />
                                                </Show>
                                            </li>
                                        )}
                                    </For>
                                </ul>
                                <Show when={is_admin()}>
                                    <button
                                        type="button"
                                        class="channel-folder-button channel-folder-new"
                                        aria-label={$t({defaultMessage: "Create new folder"})}
                                        onClick={() => {
                                            set_dialog({kind: "create"});
                                        }}
                                    >
                                        <PlusIcon class="channel-folder-icon" />
                                        <span class="channel-folder-new-text">
                                            {$t({defaultMessage: "Create new folder"})}
                                        </span>
                                    </button>
                                </Show>
                                <Show when={can_reorder()}>
                                    <p class="channel-folder-note channel-folder-order-note">
                                        {$t({
                                            defaultMessage:
                                                "Drag to change the order, which is the same for everyone.",
                                        })}
                                    </p>
                                </Show>
                                <SaveStatusIndicator status={order_status.status()} />
                            </div>
                            <div class="channel-folder-panel page-colors">
                                <For each={[folder()]} keyed={(shown) => shown.id}>
                                    {(shown) => (
                                        <FolderPanel
                                            folder={shown()}
                                            moves={moves}
                                            on_drag_channel={(channel_id) => {
                                                set_dragged_channel(channel_id);
                                                set_target_id(undefined);
                                            }}
                                            on_delete={() => {
                                                set_dialog({
                                                    kind: "delete",
                                                    folder_id: shown().id,
                                                });
                                            }}
                                        />
                                    )}
                                </For>
                                {/* An empty folder offers them itself. */}
                                <Show when={is_admin() && channel_counts().has(folder().id)}>
                                    <ChannelsWithoutFolderNote />
                                </Show>
                            </div>
                        </div>
                    )}
                </Show>
            </Show>
            <Switch>
                <Match when={dialog()?.kind === "create"}>
                    <CreateFolderDialog
                        on_created={set_chosen_id}
                        on_close={() => {
                            set_dialog(undefined);
                        }}
                    />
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
