// What the toolbar of the compose box and of the edit form does to the
// text at the cursor.

import {format_text, insert_block, insert_inline} from "./compose_format.ts";
import type {FormatType} from "./compose_format.ts";
import {apply_selection, is_after_code_fence, textarea_selection} from "./compose_textarea.ts";

export type TextareaTools = {
    format: (type: FormatType) => void;
    insert_inline: (syntax: string) => void;
    insert_block: (syntax: string, padding_newlines: number) => void;
    // Writes the character that opens suggestions, such as "@".
    start_typeahead: (character: string) => void;
};

export function create_textarea_tools(options: {
    get_textarea: () => HTMLTextAreaElement | undefined;
    // Called once the cursor is after a new code block's fence.
    offer_code_languages: () => void;
}): TextareaTools {
    return {
        format(type) {
            const textarea = options.get_textarea();
            if (textarea !== undefined) {
                apply_selection(textarea, format_text(textarea_selection(textarea), type));
                if (type === "code" && is_after_code_fence(textarea)) {
                    options.offer_code_languages();
                }
            }
        },
        insert_inline(syntax) {
            const textarea = options.get_textarea();
            if (textarea !== undefined) {
                apply_selection(textarea, insert_inline(textarea_selection(textarea), syntax));
            }
        },
        insert_block(syntax, padding_newlines) {
            const textarea = options.get_textarea();
            if (textarea !== undefined) {
                apply_selection(
                    textarea,
                    insert_block(textarea_selection(textarea), syntax, padding_newlines),
                );
            }
        },
        start_typeahead(character) {
            const textarea = options.get_textarea();
            if (textarea !== undefined) {
                const {text, start, end} = textarea_selection(textarea);
                const before = text.slice(0, start);
                // It opens none in the middle of a word.
                const syntax = /\S$/.test(before) ? ` ${character}` : character;
                const cursor = start + syntax.length;
                apply_selection(textarea, {
                    text: before + syntax + text.slice(end),
                    start: cursor,
                    end: cursor,
                });
            }
        },
    };
}
