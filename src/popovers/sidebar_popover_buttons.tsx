// What opens a channel's or a topic's popover from the left sidebar:
// the vertical ellipsis at the end of its row, and a right click on
// the row, as in Zulip.

import "./sidebar_popover_trigger.css";

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {MoreVerticalIcon} from "../icons.tsx";

import type {PopoverRequest} from "./popover_state.ts";
import {is_popover_open_from, toggle_popover} from "./popover_state.ts";

type SidebarRequest =
    {kind: "channel"; channel_id: number} | {kind: "topic"; channel_id: number; topic: string};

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
            class="sidebar-popover-trigger"
            aria-label={
                props.target.kind === "channel"
                    ? $t({defaultMessage: "Channel actions"})
                    : $t({defaultMessage: "Topic actions"})
            }
            aria-haspopup="menu"
            aria-expanded={is_popover_open_from(button) ? "true" : "false"}
            onClick={(event) => {
                toggle_popover(with_anchor(props.target, event.currentTarget));
            }}
        >
            <MoreVerticalIcon class="sidebar-popover-trigger-icon" />
        </button>
    );
}

// Opens the popover at the pointer, for a right click on a row.
export function open_sidebar_popover_at_pointer(target: SidebarRequest, event: MouseEvent): void {
    event.preventDefault();
    toggle_popover(with_anchor(target, {x: event.clientX, y: event.clientY}));
}
