// Which popover is open. As in the web app, at most one is open at a
// time: opening one closes the other, and opening the open one again
// from the same anchor closes it. The anchor may be drawn again while
// the popover is open, as a mention is when the user it names is
// renamed; the popover then moves to the new element.

import {createSignal} from "solid-js";

import type {BuiltInView} from "../left_sidebar/navigation_views.ts";
import type {Narrow} from "../narrow_url.ts";

import type {ChannelPopoverContext} from "./channel_popover_data.ts";
import type {PlaygroundLink} from "./playground_links_popover.tsx";
import type {PopoverAnchor} from "./popover.tsx";
import type {PopoverPlacement} from "./popover_position.ts";

// What a name in a list, a pill or a message tells about. The
// message_id is the message that the card opened from, such as from
// its sender's name or a mention in it.
export type CardTarget =
    | {kind: "user_card"; user_id: number; message_id?: number | undefined}
    | {kind: "user_group"; group_id: number; message_id?: number | undefined}
    | {kind: "channel_card"; channel_id: number};

export type PopoverRequest = {anchor: PopoverAnchor; placement: PopoverPlacement} & (
    | CardTarget
    | {kind: "channel"; channel_id: number; context?: ChannelPopoverContext | undefined}
    | {kind: "topic"; channel_id: number; topic: string}
    | {kind: "topic_links"; channel_id: number; topic: string}
    | {kind: "buddy_list_menu"}
    | {kind: "view"; view: SidebarMenuView}
    // The views that are not in the left sidebar's views section:
    // the unpinned ones, from its "Other views" row, or with the
    // section collapsed, those not among its icons.
    | {kind: "more_views"; condensed: boolean; in_home_view: boolean}
    | {kind: "playground_links"; links: PlaygroundLink[]}
    | {kind: "scroll_to_time"; narrow: Narrow; timestamp: number}
    // The left sidebar's menu beside its filter. Its sections'
    // collapsed state is the sidebar's own.
    | {
          kind: "left_sidebar_menu";
          // Undefined where the channels have no sections, on a phone.
          set_all_collapsed: ((collapsed: boolean) => void) | undefined;
      }
    | {kind: "channel_folder"; folder_id: number}
    // The menu of the plus beside the left sidebar's filter.
    | {kind: "add_channels"}
);

// The left sidebar's views that may have a menu: those of the web
// app, and with navigation views, every view, to pin or unpin it.
export type SidebarMenuView = BuiltInView;

const [request, set_request] = createSignal<PopoverRequest | undefined>(undefined);
// The element the open popover moved to, when its anchor was drawn
// again.
const [moved_anchor, set_moved_anchor] = createSignal<HTMLElement | undefined>(undefined);

function set_open_popover(next: PopoverRequest | undefined): void {
    set_moved_anchor(undefined);
    set_request(next);
}

// The open popover as it was asked for, which keeps its identity
// when the popover moves to a new anchor.
export {request as open_popover_request};

// The open popover, next to its current anchor.
export function open_popover(): PopoverRequest | undefined {
    const current = request();
    const anchor = moved_anchor();
    return current === undefined || anchor === undefined ? current : {...current, anchor};
}

// The anchor the open popover is next to.
export function open_popover_anchor(): PopoverAnchor | undefined {
    return moved_anchor() ?? request()?.anchor;
}

export function toggle_popover(next: PopoverRequest): void {
    const current = open_popover();
    if (current?.kind === next.kind && current.anchor === next.anchor) {
        set_open_popover(undefined);
        return;
    }
    set_open_popover(next);
}

// Opens or closes the card of a name, beside it.
export function toggle_card(card: CardTarget, anchor: HTMLElement): void {
    toggle_popover({...card, anchor, placement: "right-start"});
}

// Moves the open popover from an anchor that was drawn again to the
// element that replaced it, so that a click on the new element
// closes the popover, as a click on the old one would have.
export function move_popover_anchor(from: HTMLElement, to: HTMLElement): void {
    if (open_popover_anchor() === from) {
        set_moved_anchor(to);
    }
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
    // Read first, so that a caller whose element does not exist yet
    // still follows it.
    const open_anchor = open_popover_anchor();
    return anchor !== undefined && open_anchor === anchor;
}
