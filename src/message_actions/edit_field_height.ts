// The height of the field of a message being edited, as zulip/zulip's
// message_edit.ts (Apache-2.0).

import {onSettled} from "solid-js";

import {use_app} from "../state/app_context.ts";

import {message_edits} from "./message_edits.ts";

// Grows the field with its content, up to the CSS max-height.
function fit_height(textarea: HTMLTextAreaElement): void {
    textarea.style.setProperty("height", "auto");
    textarea.style.setProperty("height", `${textarea.scrollHeight + 2}px`);
}

export function use_edit_field_height(options: {
    message_id: () => number;
    get_textarea: () => HTMLTextAreaElement | undefined;
}): {fit: (field: HTMLTextAreaElement) => void} {
    const {state} = use_app();
    const edits = message_edits(state);

    // As Zulip, a height that the user gave the field, by dragging its
    // corner, stays. The browser sets it as the field's style.
    let fitted_height: string | undefined;

    function note_height(field: HTMLTextAreaElement): void {
        const {height} = field.style;
        if (fitted_height !== undefined && height !== fitted_height) {
            edits.keep_height(options.message_id(), height);
        }
    }

    function fit(field: HTMLTextAreaElement): void {
        note_height(field);
        const height = edits.height(options.message_id());
        if (height === undefined) {
            fit_height(field);
        } else {
            field.style.setProperty("height", height);
        }
        fitted_height = field.style.height;
    }

    // As maybe_autosize_message_edit_box.
    onSettled(() => {
        const on_resize = (): void => {
            edits.forget_heights();
            fitted_height = undefined;
            const textarea = options.get_textarea();
            if (textarea !== undefined) {
                fit(textarea);
            }
        };
        window.addEventListener("resize", on_resize);
        return () => {
            window.removeEventListener("resize", on_resize);
            const textarea = options.get_textarea();
            if (textarea !== undefined) {
                note_height(textarea);
            }
        };
    });

    return {fit};
}
