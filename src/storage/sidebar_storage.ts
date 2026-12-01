// Keeps which sidebars the user hid on a wide screen, across
// reloads, as the Zulip web app's sidebar_ui does with its
// "left-sidebar" and "right-sidebar" localStorage keys.

import * as z from "zod/mini";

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
    let text: string | null;
    try {
        text = localStorage.getItem(SIDEBARS_STORAGE_KEY);
    } catch {
        // Storage can be blocked by the browser's privacy settings.
        return shown;
    }
    if (text === null) {
        return shown;
    }
    let value: unknown;
    try {
        value = JSON.parse(text);
    } catch {
        return shown;
    }
    const result = hidden_sidebars_schema.safeParse(value);
    return result.success ? result.data : shown;
}

export function save_hidden_sidebars(hidden: HiddenSidebars): void {
    try {
        localStorage.setItem(
            SIDEBARS_STORAGE_KEY,
            JSON.stringify({left: hidden.left, right: hidden.right}),
        );
    } catch {
        // When storage is blocked, the sidebars show again after a
        // reload.
    }
}
