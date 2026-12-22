// Lists in the compose and edit boxes, ported from zulip/zulip's
// composebox_typeahead.handle_enter and compose_ui.handle_list_indent
// (Apache-2.0).

import {
    type TextSelection,
    is_bulleted,
    is_numbered,
    strip_bullet,
    strip_numbering,
} from "./compose_format.ts";
import {position_inside_code_block} from "./compose_paste.ts";
import {apply_selection, textarea_selection} from "./compose_textarea.ts";

const LIST_INDENT = "  ";

function insert_at_cursor({text, start, end}: TextSelection, inserted: string): TextSelection {
    const cursor = start + inserted.length;
    return {text: text.slice(0, start) + inserted + text.slice(end), start: cursor, end: cursor};
}

const is_list_item = (line: string): boolean => {
    const trimmed = line.trimStart();
    return is_bulleted(trimmed) || is_numbered(trimmed);
};

// The text after a new line at the cursor. A new line after a list
// item starts the next item, and one after an empty item ends the
// list instead.
export function insert_line(input: TextSelection): TextSelection {
    const {text, start, end} = input;
    if (start !== end || position_inside_code_block(text, start)) {
        return insert_at_cursor(input, "\n");
    }
    const line_start = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1;
    const line = text.slice(line_start, start);
    const item = line.trimStart();
    const indent = line.slice(0, line.length - item.length);
    let next_marker: string;
    let item_text: string;
    if (is_bulleted(item)) {
        next_marker = item.slice(0, 2);
        item_text = strip_bullet(item);
    } else if (is_numbered(item)) {
        next_marker = `${Number.parseInt(item, 10) + 1}. `;
        item_text = strip_numbering(item);
    } else {
        return insert_at_cursor(input, "\n");
    }
    if (item_text === "") {
        return {
            text: text.slice(0, line_start) + text.slice(start),
            start: line_start,
            end: line_start,
        };
    }
    return insert_at_cursor(input, `\n${indent}${next_marker}`);
}

// The text with the selected list items one level deeper, or one
// level up. Undefined where no list item is selected.
export function indent_list(
    input: TextSelection,
    direction: "deeper" | "up",
): TextSelection | undefined {
    const {text, start, end} = input;
    const block_start = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1;
    const next_newline = text.indexOf("\n", end);
    const block_end = next_newline === -1 ? text.length : next_newline;
    const lines = text.slice(block_start, block_end).split("\n");
    if (lines.every((line) => !is_list_item(line))) {
        return undefined;
    }
    const new_lines = lines.map((line) => {
        if (!is_list_item(line)) {
            return line;
        }
        return direction === "deeper" ? LIST_INDENT + line : line.replace(/^ {1,2}/, "");
    });
    const new_block = new_lines.join("\n");
    const first_line_change = new_lines[0]!.length - lines[0]!.length;
    const block_change = new_block.length - (block_end - block_start);
    return {
        text: text.slice(0, block_start) + new_block + text.slice(block_end),
        start: Math.max(block_start, start + first_line_change),
        end: Math.max(block_start, end + block_change),
    };
}

// Handles an Enter that does not send. The browser adds a plain new
// line on Enter and Shift+Enter, but not with Ctrl, Cmd or Alt, and
// it does not continue lists.
export function handle_newline_key(
    event: KeyboardEvent & {currentTarget: HTMLTextAreaElement},
): void {
    const textarea = event.currentTarget;
    event.preventDefault();
    apply_selection(textarea, insert_line(textarea_selection(textarea)));
    // As in Zulip, focusing the box again scrolls to the new line,
    // which Chromium does not do for an edit from a script.
    textarea.blur();
    textarea.focus();
}

// Handles Ctrl+] and Ctrl+[, with Cmd on a Mac, which move the
// selected list items a level. Returns whether it took the key.
export function handle_list_indent_key(
    event: KeyboardEvent & {currentTarget: HTMLTextAreaElement},
    is_mac: boolean,
): boolean {
    const is_cmd_or_ctrl = is_mac ? event.metaKey : event.ctrlKey;
    if (!is_cmd_or_ctrl || event.shiftKey || (event.key !== "]" && event.key !== "[")) {
        return false;
    }
    const result = indent_list(
        textarea_selection(event.currentTarget),
        event.key === "]" ? "deeper" : "up",
    );
    if (result === undefined) {
        return false;
    }
    event.preventDefault();
    event.stopPropagation();
    apply_selection(event.currentTarget, result);
    return true;
}
