// The choice of a theme: a small picture of the app in each.

import "./theme_picker.css";

import type {JSX} from "@solidjs/web";
import {For, createUniqueId} from "solid-js";

import {$t} from "../../i18n.ts";

import {theme_options} from "./theme_options.ts";

export function ThemePicker(props: {
    value: number;
    disabled?: boolean;
    on_change: (code: number) => void;
}): JSX.Element {
    const name = createUniqueId();
    return (
        <div class="theme-picker" role="radiogroup" aria-label={$t({defaultMessage: "Theme"})}>
            <For each={theme_options()}>
                {(option) => (
                    <label class="theme-picker-option" data-tooltip={option.note}>
                        <input
                            type="radio"
                            class="theme-picker-input"
                            name={name}
                            value={String(option.code)}
                            checked={option.code === props.value}
                            disabled={props.disabled}
                            onChange={() => {
                                props.on_change(option.code);
                            }}
                        />
                        <span
                            class={["theme-picture", `theme-picture-${option.icon_name}`]}
                            aria-hidden="true"
                        >
                            <span class="theme-picture-app theme-picture-light" />
                            <span class="theme-picture-app theme-picture-dark" />
                        </span>
                        {option.label}
                    </label>
                )}
            </For>
        </div>
    );
}
