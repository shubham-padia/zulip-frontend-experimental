// The compose box's buttons that insert syntax at the cursor, after
// the emoji button, in the web app's order from
// compose_control_buttons.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";

import {use_app} from "../state/app_context.ts";

import {ComposeGifButton} from "./compose_gif_picker.tsx";
import {ComposeSavedSnippetsButton} from "./compose_saved_snippets.tsx";
import {ComposeTimeButton} from "./compose_time_picker.tsx";

export function ComposeInsertTools(props: {
    // Preview mode turns the buttons off, as the formatting buttons.
    preview_mode: boolean;
    // Inserts syntax at the cursor, with a space around it where
    // there is none.
    insert_inline: (syntax: string) => void;
    // Inserts a block at the cursor, with this many new lines around
    // it.
    insert_block: (syntax: string, padding_newlines: number) => void;
    // The message being written.
    content: () => string;
    focus: () => void;
    is_mac: boolean;
}): JSX.Element {
    const {state} = use_app();
    return (
        <>
            <ComposeTimeButton
                disabled={props.preview_mode}
                twenty_four_hour_time={state.user_settings.twenty_four_hour_time}
                on_insert={props.insert_inline}
            />
            <ComposeGifButton
                disabled={props.preview_mode}
                insert_block={props.insert_block}
                focus={props.focus}
            />
            <ComposeSavedSnippetsButton
                disabled={props.preview_mode}
                is_mac={props.is_mac}
                content={props.content}
                insert_inline={props.insert_inline}
                focus={props.focus}
            />
        </>
    );
}
