// What opens a channel's, a topic's or a view's popover from the left
// sidebar: the vertical ellipsis at the end of its row, and a right
// click on the row, as in Zulip.

import "../controls/icon_button.css";
import "./sidebar_popover_trigger.css";
import "./sidebar_row_button.css";

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {MoreVerticalIcon} from "../icons.tsx";

import {PopoverButton} from "./popover_button.tsx";
import type {SidebarMenuView} from "./popover_state.ts";
import {toggle_popover} from "./popover_state.ts";
import {view_menu_label} from "./view_popover.tsx";

type SidebarRequest =
    | {kind: "channel"; channel_id: number}
    | {kind: "topic"; channel_id: number; topic: string}
    | {kind: "view"; view: SidebarMenuView};

function trigger_label(target: SidebarRequest): string {
    switch (target.kind) {
        case "channel":
            return $t({defaultMessage: "Channel actions"});
        case "topic":
            return $t({defaultMessage: "Topic actions"});
    }
    return view_menu_label(target.view);
}

// It opens beside the sidebar.
export function SidebarPopoverButton(props: {target: SidebarRequest}): JSX.Element {
    return (
        <PopoverButton
            popover={{...props.target, placement: "right-start"}}
            class="icon-button icon-button-small sidebar-row-button sidebar-popover-trigger"
            label={trigger_label(props.target)}
        >
            <MoreVerticalIcon class="icon-button-icon" />
        </PopoverButton>
    );
}

// Opens the popover below the pointer, as a context menu, for a right
// click on a row.
export function open_sidebar_popover_at_pointer(
    target: SidebarRequest,
    event: MouseEvent & {currentTarget: HTMLElement},
): void {
    event.preventDefault();
    const element = event.currentTarget;
    const {left, top} = element.getBoundingClientRect();
    toggle_popover({
        ...target,
        anchor: {element, x: event.clientX - left, y: event.clientY - top},
        placement: "bottom-start",
    });
}
