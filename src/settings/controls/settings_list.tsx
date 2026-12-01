// The parts of a settings list, such as the linkifiers or custom
// emoji, in the look of the "Tidy" settings redesign: the intro text,
// the header row with the list's title, buttons and filter, and the
// icon buttons of a row.

import "./settings_list.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

// A paragraph above a list.
export function SettingsListIntro(props: {children: JSX.Element}): JSX.Element {
    return <p class="settings-list-intro">{props.children}</p>;
}

// The title of a list, with its buttons and filter at the right.
export function SettingsListHeader(props: {title: string; children?: JSX.Element}): JSX.Element {
    return (
        <div class="settings-list-header">
            <h3 class="settings-list-title">{props.title}</h3>
            <Show when={props.children}>
                <div class="settings-list-header-controls">{props.children}</div>
            </Show>
        </div>
    );
}

// A square button with an icon, such as a row's delete button.
export function SettingsIconButton(props: {
    label: string;
    icon: (props: {class: string}) => JSX.Element;
    variant?: "neutral" | "danger";
    disabled?: boolean;
    class?: string;
    on_click: () => void;
}): JSX.Element {
    return (
        <button
            type="button"
            class={[
                "settings-icon-button",
                {"settings-icon-button-danger": props.variant === "danger"},
                props.class,
            ]}
            aria-label={props.label}
            title={props.label}
            disabled={props.disabled}
            onClick={() => {
                props.on_click();
            }}
        >
            {props.icon({class: "settings-icon-button-icon"})}
        </button>
    );
}
