// Keeps which sidebars the user hid on a wide screen, across
// reloads, as the Zulip web app's sidebar_ui does with its
// "left-sidebar" and "right-sidebar" localStorage keys.

import * as z from "zod/mini";

import {load_saved, save} from "./local_storage.ts";

export const SIDEBARS_STORAGE_KEY = "zulip_new_frontend.hidden_sidebars";

export type HiddenSidebars = {
    left: boolean;
    right: boolean;
};

const hidden_sidebars_schema = z.object({
    left: z.boolean(),
    right: z.boolean(),
});

const shown: HiddenSidebars = {left: false, right: false};

// Both sidebars show unless the user hid them, or when what is stored
// is not valid.
export function load_hidden_sidebars(): HiddenSidebars {
    return load_saved(SIDEBARS_STORAGE_KEY, hidden_sidebars_schema) ?? shown;
}

export function save_hidden_sidebars(hidden: HiddenSidebars): void {
    save(SIDEBARS_STORAGE_KEY, {left: hidden.left, right: hidden.right});
}
