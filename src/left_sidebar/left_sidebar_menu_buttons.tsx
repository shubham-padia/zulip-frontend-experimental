// The vertical ellipses that open the left sidebar's menu, beside
// its filter, and a channel folder's menu, beside its heading, as in
// zulip/zulip's left_sidebar.hbs and
// stream_list_section_container.hbs (Apache-2.0).

import "./left_sidebar_menu_buttons.css";

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {MoreVerticalIcon} from "../icons.tsx";
import type {PopoverRequest} from "../popovers/popover_state.ts";
import {is_popover_open_from, toggle_popover} from "../popovers/popover_state.ts";

type MenuTarget =
    | {kind: "left_sidebar_menu"; set_all_collapsed: (collapsed: boolean) => void}
    | {kind: "channel_folder"; folder_id: number};

function MenuButton(props: {target: MenuTarget; class: string; label: string}): JSX.Element {
    let button: HTMLButtonElement | undefined;
    return (
        <button
            ref={(element) => {
                button = element;
            }}
            type="button"
            class={["left-sidebar-menu-button", props.class]}
            aria-label={props.label}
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
        >
            <MoreVerticalIcon class="left-sidebar-menu-button-icon" />
        </button>
    );
}

export function LeftSidebarMenuButton(props: {
    set_all_collapsed: (collapsed: boolean) => void;
}): JSX.Element {
    return (
        <MenuButton
            target={{kind: "left_sidebar_menu", set_all_collapsed: props.set_all_collapsed}}
            class="left-sidebar-filter-menu-button"
            // As the web app's label.
            label={$t({defaultMessage: "Show channel folders"})}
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
