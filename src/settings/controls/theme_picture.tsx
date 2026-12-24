// A small picture of the app in a theme.

import "./theme_picture.css";

import type {JSX} from "@solidjs/web";

import type {ThemeOption} from "./theme_options.ts";

export function ThemePicture(props: {theme: ThemeOption}): JSX.Element {
    return (
        <span
            class={["theme-picture", `theme-picture-of-${props.theme.picture}`]}
            aria-hidden="true"
        >
            <span class="theme-picture-app theme-picture-light" />
            <span class="theme-picture-app theme-picture-dark" />
        </span>
    );
}
