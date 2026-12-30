// The channels of a folder, for its page in the organization settings
// and its dialog. Administrators add and remove channels, and move
// them to another folder.

import "./folder_channels.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, onSettled} from "solid-js";

import {UserError} from "../../api/error_text.ts";
import {ChannelTile} from "../../channels/channel_tile.tsx";
import {IconButton} from "../../controls/icon_button.tsx";
import {$t} from "../../i18n.ts";
import {CloseIcon, FolderIcon, ForwardIcon} from "../../icons.tsx";
import {CardButton} from "../../popovers/card_button.tsx";
import {Popover, PopoverMenuItem} from "../../popovers/popover.tsx";
import {use_app} from "../../state/app_context.ts";
import {get_channel_folders} from "../../state/channel_folders.ts";
import {is_organization_admin} from "../../state/permissions.ts";
import type {ChannelInfo} from "../../state/types.ts";
import {channels_by_name, set_channel_folder} from "../api/channels.ts";
import {SettingsDropdown} from "../controls/settings_dropdown.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {keep_focus_in_rows} from "../removed_row_focus.ts";
import type {SaveStatus} from "../save_status.tsx";
import {create_save_status, error_message} from "../save_status.tsx";
import {SettingsButton, SettingsEmptyState, SettingsFilterInput} from "../settings_controls.tsx";

// A folder with more channels than this has a filter for them.
const MAX_CHANNELS_WITHOUT_FILTER = 8;
// How many of the channels in no folder an empty folder offers. All
// are in the list of channels to add.
const MAX_OFFERED_CHANNELS = 8;

export type ChannelMoves = {
    status: () => SaveStatus;
    // The channel whose move is on its way.
    moving: () => number | undefined;
    // To a folder, or with null, out of the one it is in.
    move: (channel_id: number, folder_id: number | null) => Promise<void>;
};

export function create_channel_moves(): ChannelMoves {
    const {account} = use_app();
    const {status, run} = create_save_status();
    const [moving, set_moving] = createSignal<number | undefined>(undefined);
    return {
        status,
        moving,
        async move(channel_id, folder_id) {
            set_moving(channel_id);
            await run(async () => {
                try {
                    await set_channel_folder(account, channel_id, folder_id);
                } catch (error) {
                    const values = {error: error_message(error)};
                    throw new UserError(
                        folder_id === null
                            ? $t(
                                  {
                                      defaultMessage:
                                          "Failed removing channel from the folder: {error}",
                                  },
                                  values,
                              )
                            : $t(
                                  {defaultMessage: "Failed adding channel to the folder: {error}"},
                                  values,
                              ),
                    );
                }
            });
            set_moving(undefined);
        },
    };
}

// Active channels in no folder.
export function get_channels_without_folder(channels: readonly ChannelInfo[]): ChannelInfo[] {
    return channels.filter((channel) => channel.folder_id === null && !channel.is_archived);
}

function MoveChannelMenu(props: {
    channel: ChannelInfo;
    // While a move is on its way.
    busy: boolean;
    on_move: (folder_id: number) => void;
}): JSX.Element {
    const {state} = use_app();
    const [anchor, set_anchor] = createSignal<HTMLElement | undefined>(undefined);
    const other_folders = createMemo(() =>
        get_channel_folders(state).filter((folder) => folder.id !== props.channel.folder_id),
    );
    return (
        <Show when={other_folders().length > 0}>
            <IconButton
                class="settings-icon-button"
                label={$t({defaultMessage: "Move to another folder"})}
                icon={ForwardIcon}
                aria-disabled={props.busy ? "true" : undefined}
                aria-haspopup="menu"
                aria-expanded={anchor() === undefined ? "false" : "true"}
                onClick={(event) => {
                    if (props.busy) {
                        return;
                    }
                    const button = event.currentTarget;
                    set_anchor((current) => (current === undefined ? button : undefined));
                }}
            />
            <Show when={anchor()}>
                {(button) => (
                    <Popover
                        anchor={button()}
                        placement="bottom-end"
                        label={$t({defaultMessage: "Move to another folder"})}
                        role="menu"
                        class="folder-channel-menu"
                        on_close={() => {
                            set_anchor(undefined);
                        }}
                    >
                        <For each={other_folders()} keyed={(folder) => folder.id}>
                            {(folder) => (
                                <PopoverMenuItem
                                    icon={FolderIcon}
                                    label={folder().name}
                                    on_click={() => {
                                        props.on_move(folder().id);
                                    }}
                                />
                            )}
                        </For>
                    </Popover>
                )}
            </Show>
        </Show>
    );
}

type ChannelDragProps = Pick<
    JSX.HTMLAttributes<HTMLElement>,
    "draggable" | "onDragStart" | "onDragEnd"
>;

function ChannelRow(props: {
    channel: ChannelInfo;
    drag_props?: ChannelDragProps | undefined;
    // What can be done with it.
    children?: JSX.Element;
}): JSX.Element {
    return (
        <li
            class="folder-channel"
            data-stream-id={props.channel.stream_id}
            {...(props.drag_props ?? {})}
        >
            <CardButton
                class="folder-channel-name"
                card={{kind: "channel_card", channel_id: props.channel.stream_id}}
            >
                <ChannelTile channel={props.channel} class="folder-channel-tile" />
                <span dir="auto" class="folder-channel-name-text">
                    {props.channel.name}
                </span>
            </CardButton>
            {props.children}
        </li>
    );
}

export function FolderChannels(props: {
    folder_id: number;
    moves: ChannelMoves;
    // Where a channel can be dragged to another folder.
    drag_props?: (channel_id: number) => ChannelDragProps;
}): JSX.Element {
    const {state} = use_app();
    const can_manage = (): boolean => is_organization_admin(state);
    const [filter, set_filter] = createSignal("");
    const channels = createMemo(() => channels_by_name(state));
    const channels_in_folder = createMemo(() =>
        channels().filter((channel) => channel.folder_id === props.folder_id),
    );
    const has_filter = (): boolean => channels_in_folder().length > MAX_CHANNELS_WITHOUT_FILTER;
    const shown_channels = createMemo(() => {
        const query = has_filter() ? filter().trim().toLocaleLowerCase() : "";
        return channels_in_folder().filter((channel) =>
            channel.name.toLocaleLowerCase().includes(query),
        );
    });
    // As the web app: channels in other folders or none, archived
    // ones last.
    const candidates = createMemo(() =>
        channels()
            .filter((channel) => channel.folder_id !== props.folder_id)
            .toSorted((a, b) => Number(a.is_archived) - Number(b.is_archived)),
    );
    const offered_channels = createMemo(() =>
        can_manage() && channels_in_folder().length === 0
            ? get_channels_without_folder(channels()).slice(0, MAX_OFFERED_CHANNELS)
            : [],
    );
    let lists: HTMLDivElement | undefined;
    onSettled(() => (lists === undefined ? undefined : keep_focus_in_rows(lists)));
    return (
        <>
            <div class="folder-channels-header">
                <h3 class="folder-channels-title">
                    {channels_in_folder().length === 0
                        ? $t({defaultMessage: "No channels"})
                        : $t(
                              {
                                  defaultMessage:
                                      "{count, plural, one {{count} channel} other {{count} channels}}",
                              },
                              {count: channels_in_folder().length},
                          )}
                </h3>
                <Show when={can_manage()}>
                    <SettingsDropdown
                        class="folder-channels-add"
                        label={$t({defaultMessage: "Add channel"})}
                        value={undefined}
                        text_if_value_not_in_options={$t({defaultMessage: "Add channel"})}
                        no_options_text={$t({defaultMessage: "No channels to add"})}
                        busy={props.moves.moving() !== undefined}
                        options={candidates().map((channel) => ({
                            value: channel.stream_id,
                            name: channel.name,
                            channel,
                        }))}
                        on_change={(channel_id) => {
                            void props.moves.move(channel_id, props.folder_id);
                        }}
                    />
                </Show>
            </div>
            <Show when={has_filter()}>
                <SettingsFilterInput
                    value={filter()}
                    on_input={set_filter}
                    label={$t({defaultMessage: "Filter channels"})}
                />
            </Show>
            <Show when={channels_in_folder().length > 0 && shown_channels().length === 0}>
                <SettingsEmptyState>
                    {$t({defaultMessage: "No matching channels."})}
                </SettingsEmptyState>
            </Show>
            <div
                ref={(element) => {
                    lists = element;
                }}
            >
                <ul class="folder-channel-list">
                    <For each={shown_channels()} keyed={(channel) => channel.stream_id}>
                        {(channel) => (
                            <ChannelRow
                                channel={channel()}
                                drag_props={props.drag_props?.(channel().stream_id)}
                            >
                                <Show when={can_manage()}>
                                    <MoveChannelMenu
                                        channel={channel()}
                                        busy={props.moves.moving() === channel().stream_id}
                                        on_move={(folder_id) => {
                                            void props.moves.move(channel().stream_id, folder_id);
                                        }}
                                    />
                                    <SettingsIconButton
                                        label={$t({defaultMessage: "Remove channel"})}
                                        icon={CloseIcon}
                                        busy={props.moves.moving() === channel().stream_id}
                                        on_click={() => {
                                            void props.moves.move(channel().stream_id, null);
                                        }}
                                    />
                                </Show>
                            </ChannelRow>
                        )}
                    </For>
                </ul>
                <Show when={offered_channels().length > 0}>
                    <p class="folder-channels-note">
                        {$t({defaultMessage: "Not in a folder yet"})}
                    </p>
                    <ul class="folder-channel-list">
                        <For each={offered_channels()} keyed={(channel) => channel.stream_id}>
                            {(channel) => (
                                <ChannelRow
                                    channel={channel()}
                                    drag_props={props.drag_props?.(channel().stream_id)}
                                >
                                    <SettingsButton
                                        variant="quiet"
                                        size="compact"
                                        busy={props.moves.moving() === channel().stream_id}
                                        on_click={() => {
                                            void props.moves.move(
                                                channel().stream_id,
                                                props.folder_id,
                                            );
                                        }}
                                    >
                                        {$t({defaultMessage: "Add"})}
                                    </SettingsButton>
                                </ChannelRow>
                            )}
                        </For>
                    </ul>
                </Show>
            </div>
        </>
    );
}
