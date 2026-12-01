// Line icons of the preferences and notifications forms, from Lucide
// (see THIRDPARTY), drawn as src/icons.tsx draws the app's icons.
// Each also gets the class of Zulip's icon font for the same icon,
// such as zulip-icon-sun.

import type {JSX} from "@solidjs/web";
import {Match, Switch} from "solid-js";

export type PreferenceIconName =
    | "sun"
    | "moon"
    | "monitor"
    | "reset"
    | "play-circle"
    | "type-big"
    | "line-height-big"
    | "minus"
    | "plus"
    | "mute";

export function PreferenceIcon(props: {name: PreferenceIconName; class: string}): JSX.Element {
    return (
        <svg
            class={[props.class, `zulip-icon-${props.name}`]}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
        >
            <Switch>
                <Match when={props.name === "sun"}>
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                </Match>
                <Match when={props.name === "moon"}>
                    <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                </Match>
                <Match when={props.name === "monitor"}>
                    <rect width="20" height="14" x="2" y="3" rx="2" />
                    <path d="M8 21h8M12 17v4" />
                </Match>
                <Match when={props.name === "reset"}>
                    <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                    <path d="M3 3v5h5" />
                </Match>
                <Match when={props.name === "play-circle"}>
                    <circle cx="12" cy="12" r="10" />
                    <path d="m10 8 6 4-6 4Z" />
                </Match>
                <Match when={props.name === "type-big"}>
                    <path d="m4 20 8-16 8 16M7.5 13h9" />
                </Match>
                <Match when={props.name === "line-height-big"}>
                    <path d="M3 8l3-3 3 3M3 16l3 3 3-3M6 5v14M13 6h8M13 12h8M13 18h8" />
                </Match>
                <Match when={props.name === "minus"}>
                    <path d="M5 12h14" />
                </Match>
                <Match when={props.name === "plus"}>
                    <path d="M5 12h14M12 5v14" />
                </Match>
                <Match when={props.name === "mute"}>
                    <path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7M10.3 21a1.94 1.94 0 0 0 3.4 0M2 2l20 20" />
                </Match>
            </Switch>
        </svg>
    );
}
