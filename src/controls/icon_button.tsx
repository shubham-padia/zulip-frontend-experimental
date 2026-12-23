// The app's buttons that are only an icon, to close, clear, copy or
// delete something. The buttons of a toolbar or of a row that shows
// them on hover keep the styles of their bar.

import "./icon_button.css";

import type {JSX} from "@solidjs/web";
import type {Component} from "solid-js";
import {merge, omit} from "solid-js";

// "small" beside text or in a field, "bar" in a bar or a list's row,
// "large" for an overlay's own buttons.
export type IconButtonSize = "small" | "bar" | "normal" | "large";
// "inherit" takes the color of the banner the button is in, and
// "danger" turns red on hover, for what destroys something.
export type IconButtonTone = "muted" | "inherit" | "danger";

type IconButtonLook = {
    // For screen readers, and the tooltip.
    label: string;
    // A tooltip other than the label, or none.
    tooltip?: string | false;
    icon: Component<{class: string}>;
    size?: IconButtonSize;
    tone?: IconButtonTone;
};

function icon_button_class(look: IconButtonLook, extra: JSX.ClassValue): JSX.ClassValue {
    return [
        "icon-button",
        `icon-button-${look.size ?? "normal"}`,
        `icon-button-${look.tone ?? "muted"}`,
        extra,
    ];
}

function icon_button_tooltip(look: IconButtonLook): string | undefined {
    return look.tooltip === false ? undefined : (look.tooltip ?? look.label);
}

// Takes every other attribute of a button. Its children come after
// the icon, such as a tooltip with more than text.
export function IconButton(
    props: IconButtonLook & Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "size">,
): JSX.Element {
    const attributes = merge(
        {type: "button" as const},
        omit(props, "label", "tooltip", "icon", "size", "tone", "class", "children"),
    );
    return (
        <button
            {...attributes}
            class={icon_button_class(props, props.class)}
            aria-label={props.label}
            data-tooltip={icon_button_tooltip(props)}
        >
            {props.icon({class: "icon-button-icon"})}
            {props.children}
        </button>
    );
}

// A link that looks like an icon button, for going somewhere.
export function IconButtonLink(
    props: IconButtonLook & Omit<JSX.AnchorHTMLAttributes<HTMLAnchorElement>, "children">,
): JSX.Element {
    const attributes = omit(props, "label", "tooltip", "icon", "size", "tone", "class");
    return (
        <a
            {...attributes}
            class={icon_button_class(props, props.class)}
            aria-label={props.label}
            data-tooltip={icon_button_tooltip(props)}
        >
            {props.icon({class: "icon-button-icon"})}
        </a>
    );
}
