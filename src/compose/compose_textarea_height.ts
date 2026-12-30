// The height of the compose box's textarea.

import {createEffect} from "solid-js";

import type {ComposeSizing} from "./compose_size.ts";

export function use_textarea_height(options: {
    is_open: () => boolean;
    content: () => string;
    // Whether the text has files, whose chips make its lines higher.
    has_files: () => boolean;
    sizing: ComposeSizing;
    get_textarea: () => HTMLTextAreaElement | undefined;
}): void {
    // Grow the textarea with its content; CSS caps the height. The
    // taller sizes fill the box instead.
    createEffect(
        () => ({
            content: options.content(),
            has_files: options.has_files(),
            open: options.is_open(),
            size: options.sizing.size(),
        }),
        ({size}) => {
            const textarea = options.get_textarea();
            if (textarea === undefined) {
                return;
            }
            if (size !== "original") {
                textarea.style.height = "";
                return;
            }
            textarea.style.height = "auto";
            const height = textarea.scrollHeight + textarea.offsetHeight - textarea.clientHeight;
            textarea.style.height = `${height}px`;
            // As Zulip's autosize_message_content, with 5px for
            // Chrome's rounding.
            options.sizing.set_automatically_expanded(
                height + 5 >= Number.parseFloat(getComputedStyle(textarea).maxHeight),
            );
        },
    );
}
