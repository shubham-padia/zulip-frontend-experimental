// How the app looks for a spectator, who has no account to keep it
// in, as the web app's theme.ts keeps their theme. By the names of
// the user settings.

import * as z from "zod/mini";

import {load_saved, save} from "./local_storage.ts";

export const SPECTATOR_SETTINGS_KEY = "zulip_new_frontend.spectator_settings";

const spectator_settings_schema = z.object({
    color_scheme: z.optional(z.number()),
    web_font_size_px: z.optional(z.number()),
    web_line_height_percent: z.optional(z.number()),
});

export function load_spectator_settings(): Record<string, unknown> {
    return load_saved(SPECTATOR_SETTINGS_KEY, spectator_settings_schema) ?? {};
}

export function save_spectator_setting(name: string, value: unknown): void {
    save(SPECTATOR_SETTINGS_KEY, {...load_spectator_settings(), [name]: value});
}
