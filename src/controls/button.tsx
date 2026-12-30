// The app's text buttons. A button that is only an icon is an
// IconButton.

import "./button.css";

import type {JSX} from "@solidjs/web";
import {merge, omit} from "solid-js";

// "primary" for what the user came to do, at most one in a view;
// "secondary" for other actions, and Cancel; "quiet", an underlined
// word, for actions beside those or inside a banner; "plain", a word
// underlined only under the pointer, for the small actions in and around
// the message box; "danger" to confirm what destroys something, and
// "danger-quiet", a red word, for what opens a dialog to confirm.
export type ButtonVariant = "primary" | "secondary" | "quiet" | "plain" | "danger" | "danger-quiet";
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
