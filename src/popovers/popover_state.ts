// Which popover is open. As in the web app, at most one is open at a
// time: opening one closes the other, and opening the open one again
// from the same anchor closes it.

import {createSignal} from "solid-js";

import type {PopoverAnchor} from "./popover.tsx";
import type {PopoverPlacement} from "./popover_position.ts";

// A user card's message_id is the message it opened from, such as
// from its sender's name or a mention in it.
export type PopoverRequest = {anchor: PopoverAnchor; placement: PopoverPlacement} & (
    | {kind: "user_card"; user_id: number; message_id?: number | undefined}
    | {kind: "user_group"; group_id: number}
    | {kind: "channel"; channel_id: number}
    | {kind: "topic"; channel_id: number; topic: string}
    | {kind: "topic_links"; channel_id: number; topic: string}
    | {kind: "buddy_list_menu"}
    | {kind: "view"; view: SidebarMenuView}
);

// The left sidebar's views that have a menu, as in the web app.
export type SidebarMenuView = "inbox" | "recent" | "combined_feed" | "starred" | "drafts";

const [open_popover, set_open_popover] = createSignal<PopoverRequest | undefined>(undefined);

export {open_popover};

export function toggle_popover(request: PopoverRequest): void {
    const current = open_popover();
    if (current?.kind === request.kind && current.anchor === request.anchor) {
        set_open_popover(undefined);
        return;
    }
    set_open_popover(request);
}

// Opens a popover in place of the open one, even from the same
// anchor, such as a bot owner's card from the bot's.
export function replace_popover(request: PopoverRequest): void {
    set_open_popover(request);
}

export function close_popover(): void {
    set_open_popover(undefined);
}

// Whether a popover is open from this element, for its
// aria-expanded.
export function is_popover_open_from(anchor: HTMLElement | undefined): boolean {
    return anchor !== undefined && open_popover()?.anchor === anchor;
}
