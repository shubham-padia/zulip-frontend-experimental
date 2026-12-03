// The left sidebar's menus beside its filter, and a channel folder's
// menu, as zulip/zulip's channel_folders_popover.ts and
// add_stream_options_popover.ts with their templates
// left_sidebar_menu_popover.hbs, left_sidebar_folder_popover.hbs and
// left_sidebar_stream_setting_popover.hbs (Apache-2.0), in the
// Frosted look.

import "./left_sidebar_menu_popover.css";

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {
    channels_tab_hash,
    new_channel_hash,
    request_folder_filter,
} from "../channels/channels_route.ts";
import {$t} from "../i18n.ts";
import {CheckIcon, CollapseIcon, ExpandIcon, FolderIcon, HashtagIcon, PlusIcon} from "../icons.tsx";
import {FolderCogIcon} from "../settings/controls/settings_list_icons.tsx";
import {is_organization_admin} from "../settings/settings_permissions.ts";
import {use_app} from "../state/app_context.ts";
import type {
    StreamUnreadsCountDisplayPolicy,
    ViewSettingsChange,
    WebChannelDefaultView,
} from "../state/types.ts";

import {ignore_failure} from "./channel_popover.tsx";
import {open_folder_manage} from "./folder_manage_dialog.tsx";
import type {PopoverAnchor, PopoverCloseReason} from "./popover.tsx";
import {Popover, PopoverMenuItem, PopoverMenuSeparator} from "./popover.tsx";
import type {PopoverPlacement} from "./popover_position.ts";

type Choice<T> = {value: T; label: string};

// As the web app's settings_config.
function unread_count_choices(): Choice<StreamUnreadsCountDisplayPolicy>[] {
    return [
        {value: "all_channels", label: $t({defaultMessage: "All channels"})},
        {value: "unmuted_channels", label: $t({defaultMessage: "Unmuted channels and topics"})},
        {value: "no_channels", label: $t({defaultMessage: "No channels"})},
    ];
}

function channel_view_choices(): Choice<WebChannelDefaultView>[] {
    return [
        {value: "top_topic", label: $t({defaultMessage: "Top topic in the channel"})},
        {
            value: "top_unread_topic",
            label: $t({defaultMessage: "Top unread topic in the channel"}),
        },
        {value: "list_of_topics", label: $t({defaultMessage: "List of topics"})},
        {value: "channel_feed", label: $t({defaultMessage: "Channel feed"})},
    ];
}

// A group of choices of one setting, checked as the user list menu
// checks its style. Choosing the current one changes nothing.
function ChoiceGroup<T extends string>(props: {
    title: string;
    choices: Choice<T>[];
    current: T;
    on_choose: (value: T) => void;
}): JSX.Element {
    return (
        <>
            <div class="popover-menu-header" aria-hidden="true">
                {props.title}
            </div>
            <div class="left-sidebar-menu-choices" role="group" aria-label={props.title}>
                <For each={props.choices}>
                    {(choice) => (
                        <button
                            type="button"
                            class="popover-menu-item left-sidebar-menu-choice"
                            role="menuitemradio"
                            aria-checked={choice.value === props.current ? "true" : "false"}
                            onClick={() => {
                                if (choice.value !== props.current) {
                                    props.on_choose(choice.value);
                                }
                            }}
                        >
                            <span class="popover-menu-item-label">{choice.label}</span>
                            <CheckIcon class="left-sidebar-menu-check" />
                        </button>
                    )}
                </For>
            </div>
        </>
    );
}

export function LeftSidebarMenuPopover(props: {
    set_all_collapsed: (collapsed: boolean) => void;
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const change = (settings: ViewSettingsChange): void => {
        void ignore_failure(actions.update_view_settings(settings));
    };
    return (
        <Popover
            anchor={props.anchor}
            placement={props.placement}
            label={$t({defaultMessage: "Left sidebar options"})}
            role="menu"
            class="left-sidebar-menu-popover"
            on_close={props.on_close}
        >
            <PopoverMenuItem
                icon={<ExpandIcon class="popover-menu-item-icon" />}
                label={$t({defaultMessage: "Expand all sections"})}
                on_click={() => {
                    props.set_all_collapsed(false);
                }}
            />
            <PopoverMenuItem
                icon={<CollapseIcon class="popover-menu-item-icon" />}
                label={$t({defaultMessage: "Collapse all sections"})}
                on_click={() => {
                    props.set_all_collapsed(true);
                }}
            />
            <PopoverMenuItem
                icon={<FolderIcon class="popover-menu-item-icon" />}
                label={
                    state.user_settings.web_left_sidebar_show_channel_folders
                        ? $t({defaultMessage: "Don't group channels by folder"})
                        : $t({defaultMessage: "Group channels by folder"})
                }
                on_click={() => {
                    change({
                        web_left_sidebar_show_channel_folders:
                            !state.user_settings.web_left_sidebar_show_channel_folders,
                    });
                }}
            />
            <PopoverMenuSeparator />
            <ChoiceGroup
                title={$t({defaultMessage: "Show unread counts for"})}
                choices={unread_count_choices()}
                current={state.user_settings.web_stream_unreads_count_display_policy}
                on_choose={(value) => {
                    change({web_stream_unreads_count_display_policy: value});
                }}
            />
            <PopoverMenuSeparator />
            <ChoiceGroup
                title={$t({defaultMessage: "Clicking on a channel navigates to"})}
                choices={channel_view_choices()}
                current={state.user_settings.web_channel_default_view}
                on_choose={(value) => {
                    change({web_channel_default_view: value});
                }}
            />
        </Popover>
    );
}

// A channel folder's menu. As the web app, only administrators may
// manage a folder.
export function ChannelFolderPopover(props: {
    folder_id: number;
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    const {state} = use_app();
    const is_guest = (): boolean => state.users[state.current_user_id]?.is_guest === true;
    return (
        <Popover
            anchor={props.anchor}
            placement={props.placement}
            label={$t({defaultMessage: "Folder actions"})}
            role="menu"
            class="channel-folder-popover"
            on_close={props.on_close}
        >
            <PopoverMenuItem
                icon={<HashtagIcon class="popover-menu-item-icon" />}
                label={$t({defaultMessage: "View channels"})}
                href={channels_tab_hash(is_guest() ? "subscribed" : "all")}
                on_click={() => {
                    request_folder_filter(props.folder_id);
                }}
            />
            <Show when={is_organization_admin(state)}>
                <PopoverMenuItem
                    icon={<FolderCogIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Manage folder"})}
                    on_click={() => {
                        open_folder_manage(
                            props.folder_id,
                            props.anchor instanceof HTMLElement ? props.anchor : undefined,
                        );
                    }}
                />
            </Show>
        </Popover>
    );
}

// The menu of the plus beside the filter, for users who may create
// channels; for others, the plus browses channels at once.
export function AddChannelsPopover(props: {
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    return (
        <Popover
            anchor={props.anchor}
            placement={props.placement}
            label={$t({defaultMessage: "Browse or create channels"})}
            role="menu"
            class="add-channels-popover"
            on_close={props.on_close}
        >
            <PopoverMenuItem
                icon={<HashtagIcon class="popover-menu-item-icon" />}
                label={$t({defaultMessage: "Browse channels"})}
                href={channels_tab_hash("available")}
            />
            <PopoverMenuItem
                icon={<PlusIcon class="popover-menu-item-icon" />}
                label={$t({defaultMessage: "Create a channel"})}
                href={new_channel_hash}
            />
        </Popover>
    );
}
