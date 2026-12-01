// Markdown formatting for the compose box, ported from zulip/zulip's
// compose_ui.format_text and bulleted_numbered_list_util.ts
// (Apache-2.0). The functions here work on plain text and a
// selection, so they run without a DOM; compose_textarea.ts applies
// the result to a textarea.

export type TextSelection = {
    text: string;
    start: number;
    end: number;
};

export type FormatType =
    | "bold"
    | "italic"
    | "strikethrough"
    | "link"
    | "code"
    | "quote"
    | "spoiler"
    | "latex"
    | "bulleted"
    | "numbered";

const is_bulleted = (line: string): boolean =>
    line.startsWith("- ") || line.startsWith("* ") || line.startsWith("+ ");

const is_numbered = (line: string): boolean => /^\d+\. /.test(line);

const strip_bullet = (line: string): string => line.slice(2);

const strip_numbering = (line: string): string => line.slice(line.indexOf(" ") + 1);

// As text-field-edit's wrapSelection, which Zulip uses: the
// selection stays on the wrapped text.
function wrap(selection: TextSelection, before: string, after = before): TextSelection {
    const {text, start, end} = selection;
    return {
        text: text.slice(0, start) + before + text.slice(start, end) + after + text.slice(end),
        start: start + before.length,
        end: end + before.length,
    };
}

// The new text and selection after a formatting button or keyboard
// shortcut, which adds the syntax around the selection, or removes
// it where the selection already has it.
export function format_text(input: TextSelection, type: FormatType): TextSelection {
    let {text} = input;
    // Leave out new lines and spaces around the selection, except
    // before a list, where a selected new line marks the line before
    // it, as the selection highlight shows.
    const raw = text.slice(input.start, input.end);
    const start_trim =
        type === "bulleted" || type === "numbered" ? 0 : raw.length - raw.trimStart().length;
    const end_trim = raw.length - raw.trimEnd().length;
    const start = input.start + start_trim;
    const end = Math.max(start, input.end - end_trim);
    const selected_text = text.slice(start, end);
    const range = {start, end, length: end - start};
    const selection = {text, start, end};

    const is_selection_formatted = (syntax_start: string, syntax_end = syntax_start): boolean =>
        range.start >= syntax_start.length &&
        text.length - range.end >= syntax_end.length &&
        text.slice(range.start - syntax_start.length, range.start) === syntax_start &&
        text.slice(range.end, range.end + syntax_end.length) === syntax_end;

    const is_inner_text_formatted = (syntax_start: string, syntax_end = syntax_start): boolean =>
        range.length >= syntax_start.length + syntax_end.length &&
        selected_text.startsWith(syntax_start) &&
        selected_text.endsWith(syntax_end);

    // Toggles syntax around the selection. Returns whether it added
    // the syntax, with the result.
    const format = (
        syntax_start: string,
        syntax_end = syntax_start,
    ): {added: boolean; result: TextSelection} => {
        const linebreak_start = syntax_start.startsWith("\n") ? "\n" : "";
        const linebreak_end = syntax_end.endsWith("\n") ? "\n" : "";
        if (is_selection_formatted(syntax_start, syntax_end)) {
            text =
                text.slice(0, range.start - syntax_start.length) +
                linebreak_start +
                text.slice(range.start, range.end) +
                linebreak_end +
                text.slice(range.end + syntax_end.length);
            return {
                added: false,
                result: {
                    text,
                    start: range.start - syntax_start.length,
                    end: range.end - syntax_start.length,
                },
            };
        }
        if (is_inner_text_formatted(syntax_start, syntax_end)) {
            text =
                text.slice(0, range.start) +
                linebreak_start +
                text.slice(range.start + syntax_start.length, range.end - syntax_end.length) +
                linebreak_end +
                text.slice(range.end);
            return {
                added: false,
                result: {
                    text,
                    start: range.start,
                    end: range.end - syntax_start.length - syntax_end.length,
                },
            };
        }
        return {added: true, result: wrap(selection, syntax_start, syntax_end)};
    };

    const format_list = (): TextSelection => {
        const marked = type === "bulleted" ? is_bulleted : is_numbered;
        const strip = type === "bulleted" ? strip_bullet : strip_numbering;
        // Whole lines are toggled, even when partly selected.
        const before = text.slice(0, range.start);
        const after = text.slice(range.end);
        const separating_new_line_before = before.includes("\n");
        const line_start_index = separating_new_line_before ? before.lastIndexOf("\n") : -1;
        const separating_new_line_after = after.includes("\n");
        const line_end_index = separating_new_line_after
            ? after.indexOf("\n") + before.length + selected_text.length
            : text.length;
        let selected_lines = text.slice(line_start_index + 1, line_end_index);
        let before_lines = text.slice(0, Math.max(0, line_start_index));
        let after_lines = text.slice(line_end_index + 1);

        // Blank lines never have markers, so they don't decide
        // whether to mark or unmark.
        const non_blank_lines = selected_lines.split("\n").filter((line) => line.trim() !== "");
        const should_mark =
            non_blank_lines.length === 0 || non_blank_lines.some((line) => !marked(line));
        if (should_mark) {
            const lines = selected_lines.split("\n");
            // Blank lines space out the items of a list of several
            // lines; a single line is always marked.
            const skip_blank_lines = lines.length > 1;
            let counter = 1;
            selected_lines = lines
                .map((line) => {
                    if (skip_blank_lines && line.trim() === "") {
                        return line;
                    }
                    // Switching between list types replaces the
                    // marker rather than adding a second one.
                    let stripped = line;
                    if (is_bulleted(line)) {
                        stripped = strip_bullet(line);
                    } else if (is_numbered(line)) {
                        stripped = strip_numbering(line);
                    }
                    if (type === "bulleted") {
                        return `- ${stripped}`;
                    }
                    const numbered = `${counter}. ${stripped}`;
                    counter += 1;
                    return numbered;
                })
                .join("\n");
            // Keep a blank line between the list and the text after
            // it.
            if (after_lines.length > 0 && !after_lines.startsWith("\n")) {
                after_lines = `\n${after_lines}`;
            }
        } else {
            selected_lines = selected_lines
                .split("\n")
                .map((line) => strip(line))
                .join("\n");
        }
        if (separating_new_line_before) {
            before_lines += "\n";
        }
        if (separating_new_line_after) {
            after_lines = `\n${after_lines}`;
        }
        const lines_end = before_lines.length + selected_lines.length;
        return {
            text: before_lines + selected_lines + after_lines,
            start: selected_text === "" ? lines_end : before_lines.length,
            end: lines_end,
        };
    };

    const format_spoiler = (): TextSelection => {
        const start_with_break = "```spoiler \n";
        let start_without_break = "```spoiler ";
        let syntax_end = "\n```";

        // The whole spoiler block, without a header, is selected.
        if (is_inner_text_formatted(start_with_break, syntax_end)) {
            text =
                text.slice(0, range.start) +
                text.slice(range.start + start_with_break.length, range.end - syntax_end.length) +
                text.slice(range.end);
            if (text.startsWith("\n")) {
                text = text.slice(1);
            }
            return {
                text,
                start: range.start,
                end: range.end - start_with_break.length - syntax_end.length,
            };
        }

        // The whole spoiler block, with a header, is selected.
        if (is_inner_text_formatted(start_without_break, syntax_end)) {
            text =
                text.slice(0, range.start) +
                text.slice(
                    range.start + start_without_break.length,
                    range.end - syntax_end.length,
                ) +
                text.slice(range.end);
            if (text.startsWith("\n")) {
                text = text.slice(1);
            }
            return {
                text,
                start: range.start,
                end: range.end - start_without_break.length - syntax_end.length,
            };
        }

        // The text inside a spoiler block, with its header, is
        // selected.
        if (is_selection_formatted(start_without_break, syntax_end)) {
            text =
                text.slice(0, range.start - start_without_break.length) +
                selected_text +
                text.slice(range.end + syntax_end.length);
            return {
                text,
                start: range.start - start_without_break.length,
                end: range.end - start_without_break.length,
            };
        }

        // Only the text inside a spoiler block without a header is
        // selected.
        if (is_selection_formatted(start_with_break, syntax_end)) {
            text =
                text.slice(0, range.start - start_with_break.length) +
                selected_text +
                text.slice(range.end + syntax_end.length);
            return {
                text,
                start: range.start - start_with_break.length,
                end: range.end - start_with_break.length,
            };
        }

        // Only the content of a spoiler block with a header is
        // selected.
        if (
            range.start >= start_with_break.length &&
            text.length - range.end >= syntax_end.length &&
            text.slice(range.end, range.end + syntax_end.length) === syntax_end &&
            text[range.start - 1] === "\n" &&
            text.lastIndexOf(start_without_break, range.start - 1) ===
                text.lastIndexOf("\n", range.start - 2) + 1
        ) {
            const new_start = text.lastIndexOf(start_without_break, range.start);
            text =
                text.slice(0, new_start) +
                text.slice(new_start + start_without_break.length, range.start) +
                selected_text +
                text.slice(range.end + syntax_end.length);
            return {
                text,
                start: new_start,
                end: range.end - start_without_break.length,
            };
        }

        // Only the header of a spoiler block is selected.
        if (
            range.start >= start_without_break.length &&
            text.slice(range.start - start_without_break.length, range.start) ===
                start_without_break &&
            text.length - range.end >= syntax_end.length &&
            text[range.end] === "\n"
        ) {
            const header = selected_text;
            const new_end = text.indexOf(syntax_end, range.start);
            const new_start = header === "" ? range.start + 1 : range.start;
            const offset = start_without_break.length + (header === "" ? 1 : 0);
            text =
                text.slice(0, range.start - start_without_break.length) +
                text.slice(new_start, new_end) +
                text.slice(new_end + syntax_end.length);
            return {text, start: new_start - offset, end: new_end - offset};
        }

        if (range.start > 0 && text[range.start - 1] !== "\n") {
            start_without_break = `\n${start_without_break}`;
        }
        if (range.end < text.length && text[range.end] !== "\n") {
            syntax_end += "\n";
        }
        const start_with_header = `${start_without_break}Header\n`;
        const result = wrap(selection, start_with_header, syntax_end);
        // Select "Header", for the user to type over.
        return {
            text: result.text,
            start: range.start + start_without_break.length,
            end: range.start + start_with_header.length - 1,
        };
    };

    // Links are toggled in the middle of the text too, so they need
    // more checks than other syntax.
    const format_link = (): TextSelection => {
        const separator = (description: string, url: string): string =>
            description === "" || url === "" || url === "url" ? "" : " ";
        const url_to_retain = (url: string): string => (url === "url" ? "" : url);

        // [description](url), with the url selected.
        if (
            range.start >= "[](".length &&
            text.length - range.end >= ")".length &&
            text.slice(range.start - 2, range.start) === "](" &&
            text[range.end] === ")" &&
            text.lastIndexOf("[", range.start - 3) < text.lastIndexOf("]", range.start - 2)
        ) {
            const beginning = text.lastIndexOf("[", range.start);
            const description = text.slice(beginning + 1, range.start - 2);
            const url = url_to_retain(selected_text);
            const space = separator(description, url);
            text = text.slice(0, beginning) + description + space + url + text.slice(range.end + 1);
            return {
                text,
                start: range.start - 3 + space.length,
                end: range.start - 3 + space.length + url.length,
            };
        }

        // [description](url), with the description selected.
        if (
            range.start >= "[".length &&
            text.length - range.end >= "]()".length &&
            text.slice(range.start - 1, range.start) === "[" &&
            text.slice(range.end, range.end + 2) === "](" &&
            text.includes(")", range.end + 2) &&
            (!text.includes("(", range.end + 2) ||
                text.indexOf(")", range.end + 2) < text.indexOf("(", range.end + 2))
        ) {
            const url_end = text.indexOf(")", range.end);
            const url = url_to_retain(text.slice(range.end + 2, url_end));
            text =
                text.slice(0, range.start - 1) +
                selected_text +
                separator(selected_text, url) +
                url +
                text.slice(url_end + 1);
            return {text, start: range.start - 1, end: range.end - 1};
        }

        // [description](url), all selected.
        if (
            range.length >= "[]()".length &&
            text[range.start] === "[" &&
            text[range.end - 1] === ")" &&
            text.slice(range.start + 1, range.end - 1).includes("](")
        ) {
            const middle = selected_text.indexOf("](", 1);
            const description = selected_text.slice(1, middle);
            const url = url_to_retain(selected_text.slice(middle + "](".length, -1));
            const space = separator(description, url);
            text = text.slice(0, range.start) + description + space + url + text.slice(range.end);
            return {
                text,
                start: range.start,
                end: range.start + description.length + space.length + url.length,
            };
        }

        const result = wrap(selection, "[", "](url)");
        // Select the "url" placeholder: [text](url).
        const url_start = range.end + "[](".length;
        return {text: result.text, start: url_start, end: url_start + "url".length};
    };

    // Inline syntax for a selection within one line, and a fenced
    // block otherwise.
    const format_inline_or_block = (inline: string, block_start: string): TextSelection => {
        let fence_start = block_start;
        let fence_end = "\n```";
        if (
            selected_text === "" ||
            selected_text.includes("\n") ||
            is_selection_formatted(fence_start, fence_end)
        ) {
            if (range.start > 0 && text[range.start - 1] !== "\n") {
                fence_start = `\n${fence_start}`;
            }
            if (range.end < text.length && text[range.end] !== "\n") {
                fence_end += "\n";
            }
            const {added, result} = format(fence_start, fence_end);
            if (added && type === "code") {
                // Put the cursor after the opening fence, where the
                // code block's language goes.
                const cursor = range.start + fence_start.length - 1;
                return {text: result.text, start: cursor, end: cursor};
            }
            return result;
        }
        return format(inline).result;
    };

    // Toggling italics is subtle: **foo** is bold, not italic, so it
    // gets italics added, while *foo* and ***foo*** lose them.
    const format_italic = (): TextSelection => {
        const italic = "*";
        const bold = "**";
        const bold_and_italic = "***";
        let is_selected_text_italic = false;
        if (range.start >= 1 && text.length - range.end >= italic.length) {
            const has_italic_syntax =
                text.slice(range.start - italic.length, range.start) === italic &&
                text.slice(range.end, range.end + italic.length) === italic;
            if (is_selection_formatted(bold)) {
                if (
                    range.start > bold.length &&
                    text.length - range.end >= bold_and_italic.length &&
                    text.slice(range.start - bold_and_italic.length, range.start) ===
                        bold_and_italic &&
                    text.slice(range.end, range.end + bold_and_italic.length) === bold_and_italic
                ) {
                    is_selected_text_italic = true;
                }
            } else if (has_italic_syntax) {
                is_selected_text_italic = true;
            }
        }
        if (is_selected_text_italic) {
            return {
                text:
                    text.slice(0, range.start - italic.length) +
                    text.slice(range.start, range.end) +
                    text.slice(range.end + italic.length),
                start: range.start - italic.length,
                end: range.end - italic.length,
            };
        }

        let is_inner_text_italic = false;
        if (
            selected_text.length > italic.length * 2 &&
            selected_text.startsWith(italic) &&
            selected_text.endsWith(italic)
        ) {
            if (is_inner_text_formatted(bold)) {
                is_inner_text_italic =
                    selected_text.length > bold_and_italic.length * 2 &&
                    selected_text.startsWith(bold_and_italic) &&
                    selected_text.endsWith(bold_and_italic);
            } else {
                is_inner_text_italic = true;
            }
        }
        if (is_inner_text_italic) {
            return {
                text:
                    text.slice(0, range.start) +
                    text.slice(range.start + italic.length, range.end - italic.length) +
                    text.slice(range.end),
                start: range.start,
                end: range.end - italic.length * 2,
            };
        }
        return wrap(selection, italic);
    };

    switch (type) {
        case "bold":
            return format("**").result;
        case "italic":
            return format_italic();
        case "strikethrough":
            return format("~~").result;
        case "bulleted":
        case "numbered":
            return format_list();
        case "code":
            return format_inline_or_block("`", "```\n");
        case "latex":
            return format_inline_or_block("$$", "```math\n");
        case "link":
            return format_link();
        case "quote": {
            let quote_start = "```quote\n";
            let quote_end = "\n```";
            if (range.start > 0 && text[range.start - 1] !== "\n") {
                quote_start = `\n${quote_start}`;
            }
            if (range.end < text.length && text[range.end] !== "\n") {
                quote_end += "\n";
            }
            return format(quote_start, quote_end).result;
        }
    }
    return format_spoiler();
}

// As Zulip's compose_ui.handle_keydown: the formatting shortcut for
// a key press in the compose box, with Cmd on a Mac keyboard and
// Ctrl elsewhere.
export function format_shortcut(
    event: Pick<KeyboardEvent, "key" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey">,
    is_mac: boolean,
): FormatType | undefined {
    const is_cmd_or_ctrl = is_mac ? event.metaKey : event.ctrlKey;
    if (!is_cmd_or_ctrl || event.altKey) {
        return undefined;
    }
    // Lower case, so the shortcuts work with Shift or Caps Lock.
    const key = event.key.toLowerCase();
    if (key === "b") {
        return "bold";
    }
    if (key === "i" && !event.shiftKey) {
        return "italic";
    }
    if (key === "l" && event.shiftKey) {
        return "link";
    }
    if (key === "c" && event.shiftKey) {
        return "code";
    }
    return undefined;
}

// As Zulip's compose_ui.smart_insert_block: inserts a block at the
// cursor with at least padding_newlines new lines around it, putting
// the cursor after it.
export function insert_block(
    input: TextSelection,
    syntax: string,
    padding_newlines = 2,
): TextSelection {
    const before = input.text.slice(0, input.start);
    const after = input.text.slice(input.end);
    let block = syntax;
    if (before.length > 0) {
        const existing = /\n*$/.exec(before)![0].length;
        block = "\n".repeat(Math.max(0, padding_newlines - existing)) + block;
    }
    const existing_after = /^\n*/.exec(after)![0].length;
    block += "\n".repeat(Math.max(0, padding_newlines - existing_after));
    const cursor = before.length + block.length;
    return {text: before + block + after, start: cursor, end: cursor};
}

// As Zulip's compose_ui.smart_insert_inline: inserts text at the
// cursor, with a space around it where there is none, putting the
// cursor after it.
export function insert_inline(input: TextSelection, syntax: string): TextSelection {
    const is_space = (character: string | undefined): boolean =>
        character === " " || character === "\t" || character === "\n";
    const before = input.text.slice(0, input.start);
    const after = input.text.slice(input.end);
    let inline = syntax;
    if (before.length > 0 && !is_space(before.at(-1)) && !is_space(inline[0])) {
        inline = ` ${inline}`;
    }
    if (!((after.length > 0 && is_space(after[0])) || is_space(inline.at(-1)))) {
        inline += " ";
    }
    const cursor = before.length + inline.length;
    return {text: before + inline + after, start: cursor, end: cursor};
}

// As the is-url package that Zulip's compose_paste.ts uses: a loose
// check for a URL with a protocol or a leading //.
export function is_url(text: string): boolean {
    const match = /^(?:\w+:)?\/\/(\S+)$/.exec(text);
    const after_protocol = match?.[1];
    if (after_protocol === undefined) {
        return false;
    }
    return (
        /^localhost[:?\d]*(?:[^:?\d]\S*)?$/.test(after_protocol) ||
        /^[^\s.]+\.\S{2,}$/.test(after_protocol)
    );
}

// As Zulip's compose_paste.paste_handler for pasted text that is a
// URL: pasted over selected text that is not a URL itself, it makes
// the selection a Markdown link to the URL, putting the cursor after
// it. Returns undefined to leave the paste to the browser, as right
// after a link's "](".
export function paste_url_as_link(
    input: TextSelection,
    pasted_text: string,
): TextSelection | undefined {
    const url = pasted_text.trim();
    if (!is_url(url) || input.text.slice(input.start - 2, input.start) === "](") {
        return undefined;
    }
    const raw = input.text.slice(input.start, input.end);
    if (raw === "" || is_url(raw.trim())) {
        return undefined;
    }
    const start = input.start + raw.length - raw.trimStart().length;
    const end = Math.max(start, input.end - (raw.length - raw.trimEnd().length));
    const result = wrap({text: input.text, start, end}, "[", `](${url})`);
    const cursor = end + `[](${url})`.length;
    return {text: result.text, start: cursor, end: cursor};
}
