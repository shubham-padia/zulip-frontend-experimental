// Applies the plain text edits of compose_format.ts to the compose
// textarea, as zulip/zulip's compose_ui.ts does with text-field-edit
// (Apache-2.0).

import {escape_html} from "../util.ts";

import type {TextSelection} from "./compose_format.ts";
import {replace_text} from "./compose_upload.ts";

// As Zulip's common.has_mac_keyboard: whether Cmd rather than Ctrl
// is the shortcut modifier.
export function has_mac_keyboard(): boolean {
    return /mac/i.test(navigator.platform);
}

export function textarea_selection(textarea: HTMLTextAreaElement): TextSelection {
    return {
        text: textarea.value,
        start: textarea.selectionStart,
        end: textarea.selectionEnd,
    };
}

// Where a code block's language goes: right after its fence.
export function is_after_code_fence(textarea: HTMLTextAreaElement): boolean {
    return /(?:^|\n)`{3,}$/.test(textarea.value.slice(0, textarea.selectionStart));
}

// The part of the text that an edit replaces: the text between the
// longest common prefix and the longest common suffix.
export function changed_range(
    before: string,
    after: string,
): {start: number; end: number; text: string} {
    let prefix = 0;
    while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) {
        prefix += 1;
    }
    let suffix = 0;
    while (
        suffix < before.length - prefix &&
        suffix < after.length - prefix &&
        before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
    ) {
        suffix += 1;
    }
    return {
        start: prefix,
        end: before.length - suffix,
        text: after.slice(prefix, after.length - suffix),
    };
}

export function exec_command(
    command: "insertText" | "insertHTML" | "delete" | "undo" | "redo",
    text = "",
): boolean {
    try {
        // execCommand is deprecated, but it is the only way to edit
        // a textarea with undo, and every browser supports it.
        // eslint-disable-next-line @typescript-eslint/no-deprecated
        return document.execCommand(command, false, text);
    } catch {
        // Test environments without editing commands.
        return false;
    }
}

// Chrome inserts text line by line, with an input event for each and
// the more work the longer the text is, which froze the page for
// seconds after a long paste. It inserts HTML at once, and a textarea
// takes only its text. Firefox does not do this in a textarea.
function insert_text(text: string): boolean {
    return (
        (text.includes("\n") && exec_command("insertHTML", escape_html(text))) ||
        exec_command("insertText", text)
    );
}

// Replaces the textarea's text and selection. Only the changed part
// is replaced, through the browser's editing commands where it has
// them, so that the browser's undo works as for typing. Those need
// focus, so an edit that must not move the focus, such as one when
// an upload finishes, skips them. Either way the textarea gets an
// input event.
export function apply_selection(
    textarea: HTMLTextAreaElement,
    result: TextSelection,
    options: {focus?: boolean} = {},
): void {
    const focus = options.focus ?? true;
    const range = changed_range(textarea.value, result.text);
    if (range.start !== range.end || range.text !== "") {
        if (focus) {
            textarea.focus();
        }
        textarea.setSelectionRange(range.start, range.end);
        const edit = (): boolean =>
            range.text === "" ? exec_command("delete", "") : insert_text(range.text);
        if (!focus || !edit() || textarea.value !== result.text) {
            textarea.value = result.text;
            textarea.dispatchEvent(new InputEvent("input", {bubbles: true}));
        }
    }
    textarea.setSelectionRange(result.start, result.end);
}

// Replaces the first copy of a text, such as an upload's placeholder
// wherever the user moved it, without moving the focus. Returns whether
// the text was there.
export function replace_in_textarea(
    textarea: HTMLTextAreaElement | undefined,
    old_text: string,
    new_text: string,
): boolean {
    if (textarea?.isConnected !== true) {
        return false;
    }
    const result = replace_text(textarea_selection(textarea), old_text, new_text);
    if (result === undefined) {
        return false;
    }
    apply_selection(textarea, result, {focus: false});
    return true;
}

// Handles Page Up and Page Down in a message's text, as in the web
// app's hotkey.ts: they go to its very start and end. Returns whether
// it took the key.
export function handle_page_key(
    event: KeyboardEvent & {currentTarget: HTMLTextAreaElement},
): boolean {
    if (
        (event.key !== "PageUp" && event.key !== "PageDown") ||
        event.shiftKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
    ) {
        return false;
    }
    event.preventDefault();
    const textarea = event.currentTarget;
    const is_up = event.key === "PageUp";
    const cursor = is_up ? 0 : textarea.value.length;
    textarea.setSelectionRange(cursor, cursor);
    textarea.scrollTop = is_up ? 0 : textarea.scrollHeight;
    return true;
}

// The direction of the text being written. The browser finds it from
// the first letters, which for a quote are the word "quote", so as
// Zulip's rtl.ts, the letters after it decide there. An empty field,
// which the browser would take for left to right, shows its
// placeholder in the direction of the app.
export function text_direction(text: string): "auto" | "ltr" | "rtl" | undefined {
    if (text === "") {
        return undefined;
    }
    if (!text.startsWith("```quote")) {
        return "auto";
    }
    const first_letter = /\p{L}/u.exec(text.slice("```quote".length))?.[0] ?? "";
    return /[\p{Script=Adlam}\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Nko}\p{Script=Syriac}\p{Script=Thaana}]/u.test(
        first_letter,
    )
        ? "rtl"
        : "ltr";
}
