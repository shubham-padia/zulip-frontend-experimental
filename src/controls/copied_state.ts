import {createSignal, onCleanup} from "solid-js";

import {copy_text} from "../copy_text.ts";

// As the web app's copied_tooltip.show_copied_confirmation.
const COPIED_MS = 1000;

export type CopiedState = {
    // Whether text was copied a moment ago, to show a check or
    // "Copied!".
    copied: () => boolean;
    // Copies the text. Throws where the browser refuses.
    copy: (text: string) => Promise<void>;
};

// For a component with a button that copies something.
export function create_copied_state(): CopiedState {
    const [copied, set_copied] = createSignal(false);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;
    onCleanup(() => {
        disposed = true;
        clearTimeout(timer);
    });
    return {
        copied,
        async copy(text) {
            await copy_text(text);
            if (disposed) {
                return;
            }
            set_copied(true);
            clearTimeout(timer);
            timer = setTimeout(() => {
                set_copied(false);
            }, COPIED_MS);
        },
    };
}
