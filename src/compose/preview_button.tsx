// The toolbar's button that shows the message as it will look, for the
// compose box and the edit form.

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {PreviewIcon} from "../icons.tsx";

import type {MessagePreview} from "./message_preview.tsx";

export function PreviewButton(props: {
    ref: (element: HTMLButtonElement) => void;
    class: string;
    preview: MessagePreview;
}): JSX.Element {
    return (
        <button
            ref={props.ref}
            type="button"
            class={["compose-toolbar-button", props.class]}
            aria-label={$t({defaultMessage: "Preview mode"})}
            data-tooltip={
                !props.preview.is_shown()
                    ? $t({defaultMessage: "Preview mode"})
                    : $t({defaultMessage: "Exit preview mode"})
            }
            data-tooltip-hotkey="Alt P"
            aria-pressed={props.preview.is_shown() ? "true" : "false"}
            aria-keyshortcuts="Alt+P"
            onClick={() => {
                props.preview.toggle();
            }}
        >
            <PreviewIcon class="compose-toolbar-icon" />
        </button>
    );
}
