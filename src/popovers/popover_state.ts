// Which popover is open. As in the web app, at most one is open at a
// time: opening one closes the other, and opening the open one again
// from the same anchor closes it.

import {createSignal} from "solid-js";

import type {PopoverAnchor} from "./popover.tsx";
import type {PopoverPlacement} from "./popover_position.ts";

// What a popover is about.
export type PopoverTarget =
    | {kind: "user_card"; user_id: number}
    | {kind: "user_group"; group_id: number}
    | {kind: "channel"; channel_id: number}
    | {kind: "topic"; channel_id: number; topic: string};

export type PopoverRequest = {anchor: PopoverAnchor; placement: PopoverPlacement} & PopoverTarget;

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

// Replaces the open popover with one about target, next to the same
// anchor, as a group popover opens a member's card.
export function show_popover_in_place(target: PopoverTarget): void {
    const current = open_popover();
    if (current === undefined) {
        return;
    }
    set_open_popover({anchor: current.anchor, placement: current.placement, ...target});
}

export function close_popover(): void {
    set_open_popover(undefined);
}

// Whether a popover is open from this element, for its
// aria-expanded.
export function is_popover_open_from(anchor: HTMLElement | undefined): boolean {
    return anchor !== undefined && open_popover()?.anchor === anchor;
}
