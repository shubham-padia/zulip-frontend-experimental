// The line icons of settings table actions, from Lucide (see
// THIRDPARTY), as zulip/zulip's icon_button components draw them.
// Drawn inline so that they take the text color, and hidden from
// screen readers; the buttons carry the labels.

import type {JSX} from "@solidjs/web";
import {Match, Switch} from "solid-js";

export type SettingsActionIconName =
    | "user-cog"
    | "user-x"
    | "user-plus"
    | "download"
    | "link"
    | "edit"
    | "trash"
    | "send"
    | "check"
    | "grip"
    | "ban"
    | "arrow-up"
    | "arrow-down"
    | "close";

export function SettingsActionIcon(props: {
    name: SettingsActionIconName;
    class?: string;
}): JSX.Element {
    return (
        <svg
            class={props.class ?? "settings-icon-button-icon"}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
        >
            <Switch>
                <Match when={props.name === "user-cog"}>
                    <circle cx="18" cy="15" r="3" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M10 15H6a4 4 0 0 0-4 4v2" />
                    <path d="m21.7 16.4-.9-.3M15.2 13.9l-.9-.3M16.6 18.7l.3-.9M19.1 12.2l.3-.9M19.6 18.7l-.4-1M16.8 12.3l-.4-1M14.3 16.6l1-.4M20.7 13.8l1-.4" />
                </Match>
                <Match when={props.name === "user-x"}>
                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="m17 8 5 5M22 8l-5 5" />
                </Match>
                <Match when={props.name === "user-plus"}>
                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M19 8v6M22 11h-6" />
                </Match>
                <Match when={props.name === "download"}>
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <path d="m7 10 5 5 5-5M12 15V3" />
                </Match>
                <Match when={props.name === "link"}>
                    <path d="M9 17H7A5 5 0 0 1 7 7h2M15 7h2a5 5 0 1 1 0 10h-2M8 12h8" />
                </Match>
                <Match when={props.name === "edit"}>
                    <path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                    <path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z" />
                </Match>
                <Match when={props.name === "trash"}>
                    <path d="M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2M10 11v6M14 11v6" />
                </Match>
                <Match when={props.name === "send"}>
                    <path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" />
                    <path d="m21.854 2.147-10.94 10.939" />
                </Match>
                <Match when={props.name === "check"}>
                    <path d="M20 6 9 17l-5-5" />
                </Match>
                <Match when={props.name === "grip"}>
                    <circle cx="9" cy="12" r="1" />
                    <circle cx="9" cy="5" r="1" />
                    <circle cx="9" cy="19" r="1" />
                    <circle cx="15" cy="12" r="1" />
                    <circle cx="15" cy="5" r="1" />
                    <circle cx="15" cy="19" r="1" />
                </Match>
                <Match when={props.name === "ban"}>
                    <circle cx="12" cy="12" r="10" />
                    <path d="m4.9 4.9 14.2 14.2" />
                </Match>
                <Match when={props.name === "arrow-up"}>
                    <path d="m5 12 7-7 7 7M12 19V5" />
                </Match>
                <Match when={props.name === "arrow-down"}>
                    <path d="M12 5v14M19 12l-7 7-7-7" />
                </Match>
                <Match when={props.name === "close"}>
                    <path d="M18 6 6 18M6 6l12 12" />
                </Match>
            </Switch>
        </svg>
    );
}

// An icon button of a table row, labelled for screen readers and
// with the label as its tooltip.
export function SettingsIconButton(props: {
    icon: SettingsActionIconName;
    label: string;
    // A tooltip other than the label, such as why it is disabled.
    title?: string | undefined;
    intent?: "neutral" | "danger" | "success";
    disabled?: boolean;
    on_click: () => void;
    class?: string;
}): JSX.Element {
    return (
        <span class="settings-icon-button-wrapper" data-tooltip={props.title ?? props.label}>
            <button
                type="button"
                class={[
                    "settings-icon-button",
                    {
                        "settings-icon-button-danger": props.intent === "danger",
                        "settings-icon-button-success": props.intent === "success",
                    },
                    props.class,
                ]}
                aria-label={props.label}
                disabled={props.disabled}
                onClick={(event) => {
                    event.stopPropagation();
                    props.on_click();
                }}
            >
                <SettingsActionIcon name={props.icon} />
            </button>
        </span>
    );
}
