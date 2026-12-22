// The app's text buttons. The settings overlay has its own look, in
// SettingsButton; icon buttons keep the styles of the bar or row
// they are in.

import "./button.css";

import type {JSX} from "@solidjs/web";
import {merge, omit} from "solid-js";

// "primary" for what the user came to do, at most one in a view;
// "secondary" for other actions; "quiet" for Cancel and actions
// inside a banner; "danger" for what destroys something.
export type ButtonVariant = "primary" | "secondary" | "quiet" | "danger";
export type ButtonSize = "normal" | "small";

type ButtonLook = {variant: ButtonVariant; size?: ButtonSize};

export function button_class(look: ButtonLook, extra?: JSX.ClassValue): JSX.ClassValue {
    return [
        "action-button",
        `action-button-${look.variant}`,
        {"action-button-small": look.size === "small"},
        extra,
    ];
}

// Takes every attribute of a button, and is type="button" unless
// asked to submit a form.
export function Button(
    props: ButtonLook & Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "size">,
): JSX.Element {
    const attributes = merge({type: "button" as const}, omit(props, "variant", "size", "class"));
    return <button {...attributes} class={button_class(props, props.class)} />;
}

// A link that looks like a button, for going somewhere.
export function ButtonLink(
    props: ButtonLook & JSX.AnchorHTMLAttributes<HTMLAnchorElement>,
): JSX.Element {
    const attributes = omit(props, "variant", "size", "class");
    return <a {...attributes} class={button_class(props, props.class)} />;
}
