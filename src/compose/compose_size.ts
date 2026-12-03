// The open compose box's size, as zulip/zulip's compose_ui.ts
// make_compose_box_original_size, make_compose_box_intermediate_size
// and make_compose_box_full_size (Apache-2.0). The box grows with
// its message up to a limit; the user can make it taller, or as tall
// as the message view.

import type {Accessor} from "solid-js";
import {createSignal} from "solid-js";

// Zulip's original size, its "intermediate" size (compose-intermediate)
// and its full size (compose-fullscreen).
export type ComposeSize = "original" | "intermediate" | "full";

// The one size button that shows: "Expand compose box", "Maximize
// compose box" or "Collapse compose box".
export type ComposeSizeButtonKind = "expand" | "maximize" | "collapse";

// As Zulip's compose.css: the full size box collapses, while a taller
// box, or one whose message has grown to the limit (Zulip's
// automatically-expanded), offers the full size.
export function compose_size_button(
    size: ComposeSize,
    automatically_expanded: boolean,
): ComposeSizeButtonKind {
    if (size === "full") {
        return "collapse";
    }
    if (size === "intermediate" || automatically_expanded) {
        return "maximize";
    }
    return "expand";
}

// The size that a size button gives the box.
const size_after_button: Record<ComposeSizeButtonKind, ComposeSize> = {
    expand: "intermediate",
    maximize: "full",
    collapse: "original",
};

export function compose_size_after(kind: ComposeSizeButtonKind): ComposeSize {
    return size_after_button[kind];
}

export type ComposeSizing = {
    size: Accessor<ComposeSize>;
    set_size: (size: ComposeSize) => void;
    // Whether the message, at the original size, has grown to the
    // box's height limit.
    automatically_expanded: Accessor<boolean>;
    set_automatically_expanded: (automatically_expanded: boolean) => void;
    button: Accessor<ComposeSizeButtonKind>;
};

export function create_compose_sizing(): ComposeSizing {
    const [size, set_size] = createSignal<ComposeSize>("original");
    const [automatically_expanded, set_automatically_expanded] = createSignal(false);
    return {
        size,
        set_size,
        automatically_expanded,
        set_automatically_expanded,
        button: () => compose_size_button(size(), automatically_expanded()),
    };
}
