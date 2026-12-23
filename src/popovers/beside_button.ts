// Where a picker of the message box goes: next to the button that
// opened it, lined up with its start edge.

import {aligned_left} from "../layout/page_direction.ts";

import {POPOVER_EDGE_PX, POPOVER_GAP_PX} from "./popover_position.ts";

// Places an open picker above its button, as the message box is at the
// bottom of the window, or below where only there is room. Where
// neither side has enough, it covers the button rather than leave the
// window. Above the button its bottom edge is what stays in place, so
// that a list that a filter makes shorter stays next to the button.
export function place_beside_button(picker: HTMLElement, button: HTMLElement): void {
    const rect = button.getBoundingClientRect();
    const height = picker.offsetHeight;
    const left = aligned_left(rect, picker.offsetWidth, "start", POPOVER_EDGE_PX);
    const needed = height + POPOVER_GAP_PX + POPOVER_EDGE_PX;
    const space_below = window.innerHeight - rect.bottom;
    // How far the picker can be from the edge of the window that it is
    // placed from, with all of it inside.
    const furthest = Math.max(POPOVER_EDGE_PX, window.innerHeight - height - POPOVER_EDGE_PX);
    picker.style.setProperty("left", `${left}px`);
    if (rect.top >= needed || rect.top > space_below) {
        const bottom = Math.min(window.innerHeight - rect.top + POPOVER_GAP_PX, furthest);
        picker.style.setProperty("top", "auto");
        picker.style.setProperty("bottom", `${bottom}px`);
    } else {
        const top = Math.min(rect.bottom + POPOVER_GAP_PX, furthest);
        picker.style.setProperty("bottom", "auto");
        picker.style.setProperty("top", `${top}px`);
    }
}
