// What opens a channel's, a topic's or a view's popover from the left
// sidebar: the vertical ellipsis at the end of its row, and a right
// click on the row, as in Zulip.

import "../controls/icon_button.css";
import "./sidebar_popover_trigger.css";
import "./sidebar_row_button.css";

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {MoreVerticalIcon} from "../icons.tsx";

import type {PopoverRequest, SidebarMenuView} from "./popover_state.ts";
import {is_popover_open_from, toggle_popover} from "./popover_state.ts";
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

function with_anchor(target: SidebarRequest, anchor: PopoverRequest["anchor"]): PopoverRequest {
    // A menu from the ellipsis opens beside the sidebar; one from a
    // right click opens below the pointer, as a context menu.
    const placement = anchor instanceof HTMLElement ? "right-start" : "bottom-start";
    return {...target, anchor, placement};
}

export function SidebarPopoverButton(props: {target: SidebarRequest}): JSX.Element {
    let button: HTMLButtonElement | undefined;
    return (
        <button
            ref={(element) => {
                button = element;
            }}
            type="button"
            class="icon-button icon-button-small sidebar-row-button sidebar-popover-trigger"
            aria-label={trigger_label(props.target)}
            aria-haspopup="menu"
            aria-expanded={is_popover_open_from(button) ? "true" : "false"}
            onClick={(event) => {
                toggle_popover(with_anchor(props.target, event.currentTarget));
            }}
        >
            <MoreVerticalIcon class="icon-button-icon" />
        </button>
    );
}

// Opens the popover at the pointer, for a right click on a row.
export function open_sidebar_popover_at_pointer(
    target: SidebarRequest,
    event: MouseEvent & {currentTarget: HTMLElement},
): void {
    event.preventDefault();
    const element = event.currentTarget;
    const {left, top} = element.getBoundingClientRect();
    toggle_popover(with_anchor(target, {element, x: event.clientX - left, y: event.clientY - top}));
}
