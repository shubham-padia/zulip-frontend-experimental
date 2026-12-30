// Where a popover goes next to what opened it, as tippy.js places
// Zulip's popovers: on the preferred side, flipped to the other side
// when it does not fit there, and shifted to stay in the window.

import {clamp} from "../util.ts";

export type PopoverPlacement = "bottom-start" | "bottom-end" | "right-start" | "left-start";

// The placement on a right-to-left page, whose layout is mirrored.
export const mirrored_placement: Record<PopoverPlacement, PopoverPlacement> = {
    "bottom-start": "bottom-end",
    "bottom-end": "bottom-start",
    "right-start": "left-start",
    "left-start": "right-start",
};

export type Rect = {left: number; top: number; right: number; bottom: number};

export type PopoverSide = "above" | "below";

export type PopoverPosition = {
    left: number;
    top: number;
    // The point the popover grows from, relative to its top left:
    // the anchor's center, as far as it is inside the popover.
    origin_x: number;
    origin_y: number;
};

// The gap between the anchor and the popover, and the least space
// kept between the popover and the window's edges.
export const POPOVER_GAP_PX = 6;
export const POPOVER_EDGE_PX = 8;

// A side with this much room is good enough for a popover that shares
// the window with its anchor, and one with less than the other shows
// too little of it.
const ENOUGH_ROOM_PX = 320;
const LEAST_ROOM_PX = 200;

// Where a popover goes that must not cover its anchor, and how high it
// can be there. It does not depend on how high the popover is, so that
// one that gets shorter stays on its side. Undefined in a window that is
// too low for both.
export function room_beside_anchor(
    anchor: Rect,
    viewport_height: number,
): {side: PopoverSide; height: number} | undefined {
    const taken = POPOVER_GAP_PX + POPOVER_EDGE_PX;
    const below = viewport_height - anchor.bottom - taken;
    const above = anchor.top - taken;
    const room: {side: PopoverSide; height: number} =
        below >= ENOUGH_ROOM_PX || below >= above
            ? {side: "below", height: below}
            : {side: "above", height: above};
    return room.height < LEAST_ROOM_PX ? undefined : room;
}

export function compute_popover_position(
    anchor: Rect,
    size: {width: number; height: number},
    viewport: {width: number; height: number},
    placement: PopoverPlacement,
    // The side of the anchor that room_beside_anchor chose, instead of
    // one that the size fits in, which a part of a pixel can change.
    chosen_side?: PopoverSide,
): PopoverPosition {
    const {width, height} = size;
    const fits_below = anchor.bottom + POPOVER_GAP_PX + height <= viewport.height - POPOVER_EDGE_PX;
    const fits_above = anchor.top - POPOVER_GAP_PX - height >= POPOVER_EDGE_PX;
    const fits_right = anchor.right + POPOVER_GAP_PX + width <= viewport.width - POPOVER_EDGE_PX;
    const fits_left = anchor.left - POPOVER_GAP_PX - width >= POPOVER_EDGE_PX;

    let left: number;
    let top: number;
    switch (placement) {
        case "bottom-start":
        case "bottom-end":
            left = placement === "bottom-start" ? anchor.left : anchor.right - width;
            top =
                (chosen_side ?? (!fits_below && fits_above ? "above" : "below")) === "above"
                    ? anchor.top - POPOVER_GAP_PX - height
                    : anchor.bottom + POPOVER_GAP_PX;
            break;
        case "right-start":
            left =
                !fits_right && fits_left
                    ? anchor.left - POPOVER_GAP_PX - width
                    : anchor.right + POPOVER_GAP_PX;
            top = anchor.top;
            break;
        case "left-start":
            left =
                !fits_left && fits_right
                    ? anchor.right + POPOVER_GAP_PX
                    : anchor.left - POPOVER_GAP_PX - width;
            top = anchor.top;
            break;
    }
    // Shift into the window. A popover taller than the window keeps
    // its top in view, and scrolls.
    left = clamp(left, POPOVER_EDGE_PX, viewport.width - width - POPOVER_EDGE_PX);
    top = Math.max(POPOVER_EDGE_PX, Math.min(top, viewport.height - height - POPOVER_EDGE_PX));
    return {
        left,
        top,
        origin_x: clamp((anchor.left + anchor.right) / 2 - left, 0, width),
        origin_y: clamp((anchor.top + anchor.bottom) / 2 - top, 0, height),
    };
}
