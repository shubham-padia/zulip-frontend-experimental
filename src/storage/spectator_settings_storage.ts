// How the app looks, and its language, for a spectator, who has no account to keep it
// in, as the web app's theme.ts keeps their theme. By the names of
// the user settings.

import * as z from "zod/mini";

import {browser_language} from "../i18n.ts";

import {load_saved, save} from "./local_storage.ts";

export const SPECTATOR_SETTINGS_KEY = "zulip_new_frontend.spectator_settings";

const spectator_settings_schema = z.object({
    color_scheme: z.optional(z.number()),
    web_font_size_px: z.optional(z.number()),
    web_line_height_percent: z.optional(z.number()),
    default_language: z.optional(z.string()),
});

type SpectatorSettings = z.infer<typeof spectator_settings_schema>;

export function load_spectator_settings(): SpectatorSettings {
    return load_saved(SPECTATOR_SETTINGS_KEY, spectator_settings_schema) ?? {};
}

// The language of a spectator's app and of the login page: the one
// picked in the main menu, or, as the server's logged-out pages, the
// browser's.
export function signed_out_language(): string {
    return load_spectator_settings().default_language ?? browser_language(navigator.languages);
}

export function save_spectator_setting(name: string, value: unknown): void {
    save(SPECTATOR_SETTINGS_KEY, {...load_spectator_settings(), [name]: value});
}
