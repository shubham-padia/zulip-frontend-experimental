// The dialogs that create, manage and delete a channel folder. The
// left sidebar and a channel's settings open them too.

import "./org_lists.css";
import "./channel_folders.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId} from "solid-js";
import * as z from "zod/mini";

import {UserError} from "../../api/error_text.ts";
import {ChannelTile} from "../../channels/channel_tile.tsx";
import {TextArea, text_area_formats} from "../../controls/text_area.tsx";
import {create_form_value} from "../../forms/form_value.ts";
import {$t} from "../../i18n.ts";
import {CloseIcon} from "../../icons.tsx";
import {CardButton} from "../../popovers/card_button.tsx";
import {use_app} from "../../state/app_context.ts";
import {is_organization_admin} from "../../state/permissions.ts";
import type {ChannelFolder} from "../../state/types.ts";
import {create_channel_folder, update_channel_folder} from "../api/channel_folders.ts";
import {channels_by_name, set_channel_folder} from "../api/channels.ts";
import {DialogTextField} from "../controls/dialog_text_field.tsx";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {error_message} from "../save_status.tsx";
import {
    SettingsButton,
    SettingsEmptyState,
    SettingsFilterInput,
    SettingsSelect,
} from "../settings_controls.tsx";
import {read_setting} from "../settings_data.ts";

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

// The name and the description of a folder, new or not.
function FolderFields(props: {
    name: string;
    description: string;
    disabled?: boolean;
    on_name: (name: string) => void;
    on_description: (description: string) => void;
}): JSX.Element {
    const id = createUniqueId();
    const limits = use_folder_limits();
    return (
        <>
            <DialogTextField
                label={$t({defaultMessage: "Channel folder name"})}
                value={props.name}
                disabled={props.disabled === true}
                maxlength={limits.name()}
                on_input={props.on_name}
            />
            <label class="org-list-dialog-label" for={`${id}-description`}>
                {$t({defaultMessage: "Description"})}
            </label>
            <TextArea
                formats={text_area_formats}
                id={`${id}-description`}
                class="org-list-dialog-input"
                value={props.description}
                disabled={props.disabled === true}
                maxlength={limits.description()}
                on_input={props.on_description}
            />
        </>
    );
}

// Also offered beside a channel's folder in its settings, which then
// picks the new folder.
export function CreateFolderDialog(props: {
    on_close: () => void;
    on_created?: (folder_id: number) => void;
}): JSX.Element {
    const {account} = use_app();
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
            <FolderFields
                name={name()}
                description={description()}
                on_name={set_name}
                on_description={set_description}
            />
        </SettingsDialog>
    );
}

type FolderBanner = {kind: "success" | "failed"; message: string};

export function ManageFolderDialog(props: {
    folder: ChannelFolder;
    on_close: () => void;
}): JSX.Element {
    const {state, account} = use_app();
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

    const channels = createMemo(() => channels_by_name(state));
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
            .toSorted((a, b) => Number(a.is_archived) - Number(b.is_archived)),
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
            <FolderFields
                name={name()}
                description={description()}
                disabled={!can_manage()}
                on_name={set_name}
                on_description={set_description}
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
        const channel_ids = channels_by_name(state)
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
