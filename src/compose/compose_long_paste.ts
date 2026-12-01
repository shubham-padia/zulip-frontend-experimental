// What to offer for a long paste, as zulip/zulip's
// web/src/compose_paste.ts (Apache-2.0) does: from 2000 characters,
// to turn the pasted text into a file after it is pasted; from 5000,
// to choose between pasting it and turning it into a file, before
// it is pasted.

import {$t} from "../i18n.ts";

export const minimum_paste_size_for_file = 2000;
export const minimum_paste_size_to_avoid_direct_paste = 5000;

export type LongPasteOptions = {
    // Whether the text waits for the user to choose to paste it.
    show_paste_button: boolean;
};

export function long_paste_options(pasted_text: string): LongPasteOptions | undefined {
    if (pasted_text.length < minimum_paste_size_for_file) {
        return undefined;
    }
    return {show_paste_button: pasted_text.length >= minimum_paste_size_to_avoid_direct_paste};
}

// The pasted text as a text file to upload.
export function pasted_text_file(text: string): File {
    const filename = `${$t({defaultMessage: "PastedText"})}.txt`;
    return new File([text], filename, {type: "text/plain"});
}
