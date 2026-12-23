// What every alert above the navbar is made of: its text, and the
// buttons or links after it.

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";

export function AlertBody(props: {label: string; children: JSX.Element}): JSX.Element {
    return (
        <>
            <span class="navbar-alert-label">{props.label}</span>
            <span class="navbar-alert-buttons">{props.children}</span>
        </>
    );
}

export function AlertButton(props: {
    label: string;
    // For the choice that only puts the alert away.
    quiet?: boolean;
    disabled?: boolean;
    on_click: () => void;
}): JSX.Element {
    return (
        <button
            type="button"
            class={[
                "frame-banner-button navbar-alert-button",
                {"navbar-alert-button-quiet": props.quiet === true},
            ]}
            disabled={props.disabled === true}
            onClick={() => {
                props.on_click();
            }}
        >
            {props.label}
        </button>
    );
}

export function AlertLink(props: {
    label: string;
    href: string;
    // Whether the page opens in a new tab.
    external?: boolean;
}): JSX.Element {
    return (
        <a
            class="frame-banner-button navbar-alert-button"
            href={props.href}
            target={props.external === true ? "_blank" : undefined}
            rel={props.external === true ? "noopener noreferrer" : undefined}
        >
            {props.label}
        </a>
    );
}

export function LearnMoreLink(props: {href: string}): JSX.Element {
    return <AlertLink label={$t({defaultMessage: "Learn more"})} href={props.href} external />;
}
