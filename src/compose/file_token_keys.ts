// Makes the tokens of files behave as one letter each in the field of a
// message: the cursor steps over them, and keys delete, copy and paste
// them whole.

import {apply_selection, textarea_selection} from "./compose_textarea.ts";
import {find_file_tokens, selection_around_tokens} from "./file_tokens.ts";

// Calls on_selection with each change of the selection. Returns what
// removes the listeners.
export function handle_file_tokens(
    textarea: HTMLTextAreaElement,
    options: {
        // Puts text of the field on the clipboard.
        copy: (text: string, clipboard: DataTransfer) => void;
        // What to paste, where it was copied from this field.
        pasted_text: (clipboard: DataTransfer) => string | undefined;
        on_selection: (selection: {start: number; end: number}) => void;
    },
): () => void {
    let before = {start: textarea.selectionStart, end: textarea.selectionEnd};
    // Rather than with the pointer.
    let is_keyboard = false;

    function keep_ends_out_of_tokens(): void {
        if (document.activeElement !== textarea) {
            return;
        }
        const {start, end} = selection_around_tokens(
            textarea_selection(textarea),
            before,
            is_keyboard,
        );
        if (start !== textarea.selectionStart || end !== textarea.selectionEnd) {
            textarea.setSelectionRange(start, end, textarea.selectionDirection);
        }
        before = {start, end};
        options.on_selection(before);
    }

    // Before the browser deletes one letter of a token.
    function on_beforeinput(event: InputEvent): void {
        keep_ends_out_of_tokens();
        const {text, start, end} = textarea_selection(textarea);
        if (start !== end) {
            return;
        }
        const token = find_file_tokens(text).find((token) =>
            event.inputType === "deleteContentBackward"
                ? token.end === start
                : event.inputType === "deleteContentForward" && token.start === start,
        );
        if (token !== undefined) {
            event.preventDefault();
            apply_selection(textarea, {
                text: text.slice(0, token.start) + text.slice(token.end),
                start: token.start,
                end: token.start,
            });
        }
    }

    function on_copy(event: ClipboardEvent): void {
        const {text, start, end} = textarea_selection(textarea);
        const selected = text.slice(start, end);
        if (event.clipboardData === null || find_file_tokens(selected).length === 0) {
            return;
        }
        event.preventDefault();
        options.copy(selected, event.clipboardData);
        if (event.type === "cut" && !textarea.readOnly) {
            apply_selection(textarea, {
                text: text.slice(0, start) + text.slice(end),
                start,
                end: start,
            });
        }
    }

    // Before the other listeners, which would paste the text as it is.
    function on_paste(event: ClipboardEvent): void {
        const pasted =
            event.clipboardData === null ? undefined : options.pasted_text(event.clipboardData);
        if (pasted === undefined || textarea.readOnly) {
            return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        const {text, start, end} = textarea_selection(textarea);
        const pasted_end = start + pasted.length;
        apply_selection(textarea, {
            text: text.slice(0, start) + pasted + text.slice(end),
            start: pasted_end,
            end: pasted_end,
        });
    }

    // Browsers change the spaces of what is dragged, which would make a
    // file plain text.
    function on_dragstart(event: DragEvent): void {
        const {text, start, end} = textarea_selection(textarea);
        if (find_file_tokens(text.slice(start, end)).length > 0) {
            event.preventDefault();
        }
    }

    const removed = new AbortController();
    const {signal} = removed;
    document.addEventListener("selectionchange", keep_ends_out_of_tokens, {signal});
    textarea.addEventListener("beforeinput", on_beforeinput, {signal});
    textarea.addEventListener(
        "keydown",
        () => {
            // Browsers tell of a change of the selection only later, which
            // may be after the next key.
            keep_ends_out_of_tokens();
            is_keyboard = true;
        },
        {signal},
    );
    textarea.addEventListener(
        "pointerdown",
        () => {
            is_keyboard = false;
        },
        {signal},
    );
    textarea.addEventListener("dragstart", on_dragstart, {signal});
    textarea.addEventListener("copy", on_copy, {signal});
    textarea.addEventListener("cut", on_copy, {signal});
    textarea.addEventListener("paste", on_paste, {signal, capture: true});
    return () => {
        removed.abort();
    };
}
