// A button that opens a popover beside it, and says whether it is open.
// How it looks is up to its class and content.

import type {JSX} from "@solidjs/web";

import type {PopoverRequest} from "./popover_state.ts";
import {is_popover_open_from, toggle_popover} from "./popover_state.ts";

type WithoutAnchor<Request> = Request extends unknown ? Omit<Request, "anchor"> : never;

// The feed draws many of these, so the attributes are named rather than
// spread.
export function PopoverButton(props: {
    popover: WithoutAnchor<PopoverRequest>;
    // What the popover is to screen readers: a menu, unless it is a
    // card.
    popup?: "menu" | "dialog";
    class?: JSX.ClassValue;
    dir?: "auto";
    // For a button without text of its own.
    label?: string;
    tooltip?: string;
    tooltip_note?: string;
    // Whether the arrow keys of Inbox and Recent conversations reach it.
    is_nav_column?: boolean;
    children: JSX.Element;
}): JSX.Element {
    let button: HTMLButtonElement | undefined;
    return (
        <button
            ref={(element) => {
                button = element;
            }}
            type="button"
            dir={props.dir}
            class={props.class}
            data-nav-col={props.is_nav_column === true ? "" : undefined}
            data-tooltip={props.tooltip}
            data-tooltip-note={props.tooltip_note}
            aria-label={props.label}
            aria-haspopup={props.popup ?? "menu"}
            aria-expanded={is_popover_open_from(button) ? "true" : "false"}
            onClick={(event) => {
                toggle_popover({...props.popover, anchor: event.currentTarget});
            }}
        >
            {props.children}
        </button>
    );
}
