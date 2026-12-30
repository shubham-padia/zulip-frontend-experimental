// The buttons that open the left sidebar's menus, beside its filter,
// and a channel folder's menu, beside its heading, as in
// zulip/zulip's left_sidebar.hbs and
// stream_list_section_container.hbs (Apache-2.0).

import "./left_sidebar_menu_buttons.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {can_create_channels} from "../channels/channel_permissions.ts";
import {channels_settings_section_url} from "../channels/channels_route.ts";
import {IconButton, IconButtonLink} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import type {IconComponent} from "../icons.tsx";
import {MoreVerticalIcon, PlusIcon} from "../icons.tsx";
import type {PopoverRequest} from "../popovers/popover_state.ts";
import {is_popover_open_from, toggle_popover} from "../popovers/popover_state.ts";
import {use_app} from "../state/app_context.ts";

type MenuTarget =
    | {
          kind: "left_sidebar_menu";
          set_all_collapsed: ((collapsed: boolean) => void) | undefined;
      }
    | {kind: "channel_folder"; folder_id: number}
    | {kind: "add_channels"};

function MenuButton(props: {
    target: MenuTarget;
    class: string;
    label: string;
    icon?: IconComponent;
}): JSX.Element {
    let button: HTMLButtonElement | undefined;
    return (
        <IconButton
            ref={(element) => {
                button = element;
            }}
            icon={props.icon ?? MoreVerticalIcon}
            size="small"
            class={["left-sidebar-menu-button", props.class]}
            label={props.label}
            tooltip={false}
            aria-haspopup="menu"
            aria-expanded={is_popover_open_from(button) ? "true" : "false"}
            onClick={(event) => {
                const request: PopoverRequest = {
                    ...props.target,
                    anchor: event.currentTarget,
                    placement: "right-start",
                };
                toggle_popover(request);
            }}
        />
    );
}

// Without set_all_collapsed, on a phone, the menu leaves out what is
// about sections.
export function LeftSidebarMenuButton(props: {
    set_all_collapsed: ((collapsed: boolean) => void) | undefined;
}): JSX.Element {
    return (
        <MenuButton
            target={{kind: "left_sidebar_menu", set_all_collapsed: props.set_all_collapsed}}
            class="left-sidebar-filter-menu-button"
            label={
                props.set_all_collapsed === undefined
                    ? $t({defaultMessage: "Left sidebar options"})
                    : // As the web app's label.
                      $t({defaultMessage: "Show channel folders"})
            }
        />
    );
}

export function FolderMenuButton(props: {folder_id: number}): JSX.Element {
    return (
        <MenuButton
            target={{kind: "channel_folder", folder_id: props.folder_id}}
            class="left-sidebar-folder-menu-button"
            label={$t({defaultMessage: "Folder actions"})}
        />
    );
}

// The plus beside the filter, as the web app's add_streams_button:
// a menu to browse or create channels, or for users who may not
// create them, a link to browse them.
export function AddChannelsButton(): JSX.Element {
    const {state} = use_app();
    return (
        <Show
            when={can_create_channels(state)}
            fallback={
                <IconButtonLink
                    icon={PlusIcon}
                    size="small"
                    class="left-sidebar-menu-button left-sidebar-add-channels-button"
                    href={channels_settings_section_url("all")}
                    label={$t({defaultMessage: "Browse channels"})}
                />
            }
        >
            <MenuButton
                target={{kind: "add_channels"}}
                class="left-sidebar-add-channels-button"
                label={$t({defaultMessage: "Browse or create channels"})}
                icon={PlusIcon}
            />
        </Show>
    );
}
