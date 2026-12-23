// The settings that change how the whole page looks. They apply live,
// from user_settings events.

import {createEffect} from "solid-js";
import * as z from "zod/mini";

import {media_preview_size_em} from "../rendered_markdown/thumbnail.ts";
import {read_user_setting} from "../settings/settings_data.ts";
import type {AppState} from "../state/types.ts";

import {color_scheme_css} from "./color_scheme.ts";
import {information_density_css, user_font_size_px} from "./information_density.ts";

// Sets the variables on the page while the caller is there.
function use_root_variables(variables: () => Record<string, string>): void {
    createEffect(variables, (current) => {
        const root = document.documentElement.style;
        for (const [name, value] of Object.entries(current)) {
            root.setProperty(name, value);
        }
        return () => {
            for (const name of Object.keys(current)) {
                root.removeProperty(name);
            }
        };
    });
}

export function use_page_appearance(state: AppState): void {
    // As the web app's theme setting.
    use_root_variables(() => ({
        "--page-color-scheme": color_scheme_css(
            read_user_setting(state.settings_data, "color_scheme", z.number()),
        ),
    }));
    // As the web app's font size and line spacing settings.
    use_root_variables(() =>
        information_density_css(
            user_font_size_px(state.settings_data),
            read_user_setting(state.settings_data, "web_line_height_percent", z.number()),
        ),
    );
    // As the web app's thumbnail.set_media_preview_size_css_variable.
    use_root_variables(() => ({
        "--media-preview-max-height": `${media_preview_size_em(state.settings_data)}em`,
    }));
}
