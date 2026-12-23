// A button among the controls of a recipient header. It names its
// attributes rather than spreading them, since the feed draws many.

import type {JSX} from "@solidjs/web";
import type {Component} from "solid-js";

import "../controls/icon_button.css";
import "./recipient_header.css";

// No attribute for a button without such a state.
function aria_state(state: boolean | undefined): "true" | "false" | undefined {
    if (state === undefined) {
        return undefined;
    }
    return state ? "true" : "false";
}

export function RecipientHeaderButton(props: {
    ref?: (element: HTMLButtonElement) => void;
    type?: "button" | "submit";
    class: JSX.ClassValue;
    // For screen readers, and the tooltip.
    label: string;
    // A tooltip other than the label.
    tooltip?: string | undefined;
    icon: Component<{class: string}>;
    disabled?: boolean;
    // For a button that turns something on and off.
    pressed?: boolean;
    // For a button that opens a menu.
    menu_open?: boolean;
    on_click?: (event: MouseEvent & {currentTarget: HTMLButtonElement}) => void;
}): JSX.Element {
    return (
        <button
            ref={(element) => {
                props.ref?.(element);
            }}
            type={props.type ?? "button"}
            class={["icon-button icon-button-bar", props.class]}
            aria-label={props.label}
            data-tooltip={props.tooltip ?? props.label}
            aria-pressed={aria_state(props.pressed)}
            aria-haspopup={props.menu_open === undefined ? undefined : "menu"}
            aria-expanded={aria_state(props.menu_open)}
            disabled={props.disabled}
            onClick={(event) => {
                props.on_click?.(event);
            }}
        >
            {props.icon({class: "icon-button-icon"})}
        </button>
    );
}
