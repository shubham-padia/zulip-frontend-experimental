// Where a tooltip goes next to what it describes, as tippy.js places
// Zulip's tooltips: centered on the preferred side, flipped to the
// other side when it does not fit there, and shifted to stay in the
// window.

export type TooltipPlacement = "top" | "bottom" | "left" | "right";

export type Rect = {left: number; top: number; right: number; bottom: number};

// The gap between the anchor and the tooltip, as Frosted's #tip, and
// the least space kept between the tooltip and the window's edges.
export const TOOLTIP_GAP_PX = 6;
export const TOOLTIP_EDGE_PX = 6;

const opposite: Record<TooltipPlacement, TooltipPlacement> = {
    top: "bottom",
    bottom: "top",
    left: "right",
    right: "left",
};

// The side on a right-to-left page, whose layout is mirrored.
export const mirrored_side: Record<TooltipPlacement, TooltipPlacement> = {
    top: "top",
    bottom: "bottom",
    left: "right",
    right: "left",
};

function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(value, max));
}

function place_on(
    side: TooltipPlacement,
    anchor: Rect,
    size: {width: number; height: number},
): {left: number; top: number} {
    const center_x = (anchor.left + anchor.right) / 2 - size.width / 2;
    const center_y = (anchor.top + anchor.bottom) / 2 - size.height / 2;
    switch (side) {
        case "top":
            return {left: center_x, top: anchor.top - TOOLTIP_GAP_PX - size.height};
        case "bottom":
            return {left: center_x, top: anchor.bottom + TOOLTIP_GAP_PX};
        case "left":
            return {left: anchor.left - TOOLTIP_GAP_PX - size.width, top: center_y};
        default:
            // "right"
            return {left: anchor.right + TOOLTIP_GAP_PX, top: center_y};
    }
}

// Whether the tooltip fits on its side, along the axis away from the
// anchor; the shift below keeps the other axis in the window.
function fits_on(
    side: TooltipPlacement,
    position: {left: number; top: number},
    size: {width: number; height: number},
    viewport: {width: number; height: number},
): boolean {
    if (side === "top" || side === "bottom") {
        return (
            position.top >= TOOLTIP_EDGE_PX &&
            position.top + size.height <= viewport.height - TOOLTIP_EDGE_PX
        );
    }
    return (
        position.left >= TOOLTIP_EDGE_PX &&
        position.left + size.width <= viewport.width - TOOLTIP_EDGE_PX
    );
}

export function compute_tooltip_position(
    anchor: Rect,
    size: {width: number; height: number},
    viewport: {width: number; height: number},
    placement: TooltipPlacement,
): {left: number; top: number; side: TooltipPlacement} {
    let side = placement;
    let position = place_on(side, anchor, size);
    const flipped = place_on(opposite[side], anchor, size);
    if (
        !fits_on(side, position, size, viewport) &&
        fits_on(opposite[side], flipped, size, viewport)
    ) {
        side = opposite[side];
        position = flipped;
    }
    return {
        left: clamp(position.left, TOOLTIP_EDGE_PX, viewport.width - size.width - TOOLTIP_EDGE_PX),
        top: clamp(position.top, TOOLTIP_EDGE_PX, viewport.height - size.height - TOOLTIP_EDGE_PX),
        side,
    };
}
