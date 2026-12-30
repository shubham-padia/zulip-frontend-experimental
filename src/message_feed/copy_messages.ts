// Copying messages from the feed, as zulip/zulip's
// web/src/copy_messages.ts (Apache-2.0). A selection within one
// message is the browser's to copy, with its ends widened to whole
// mentions, timestamps and math. A selection across messages copies
// each message's sender and content, with a recipient line wherever
// the conversation changes, as HTML and as plain text.

import {EMOJI_IMAGE_SELECTOR, MENTION_SELECTOR} from "../compose/compose_paste.ts";
import {show_selected_quotes_for_copy} from "../rendered_markdown/quotes.ts";
import {find_channel} from "../state/channel_info.ts";
import type {AppState, Message} from "../state/types.ts";
import {get_final_topic_display_name} from "../topics.ts";

import {direct_message_label} from "./direct_message_recipients.ts";
import {same_recipient} from "./message_groups.ts";

type RangeContainer = "start" | "end";

// What the copy handler writes to of a copy event.
export type CopyEvent = {readonly clipboardData: Pick<DataTransfer, "setData"> | null};

export type CopyContext = {
    message: (message_id: number) => Message | undefined;
    // The recipient line of a conversation's messages, such as
    // "Verona > lunch", without its date.
    recipient_text: (message: Message) => string;
    // The date of the recipient header over a message, such as
    // "Today".
    recipient_date: (message_id: number) => string;
};

export function copy_context(
    state: AppState,
    recipient_date: CopyContext["recipient_date"],
): CopyContext {
    return {
        message: (message_id) => state.messages[message_id],
        recipient_text(message) {
            if (message.type === "stream") {
                const channel_name = find_channel(state, message.stream_id)?.name ?? "";
                const topic = get_final_topic_display_name(message.topic, state.realm);
                return `${channel_name} > ${topic}`;
            }
            return direct_message_label(message.recipient_ids, state);
        },
        recipient_date,
    };
}

const ROW_SELECTOR = ".message-row[data-message-id]";
// A message's content, or a /me message's text.
const CONTENT_SELECTOR = ".message-content, .message-status-text";

function get_nearest_html_element(node: Node | null): Element | null {
    if (node === null || node instanceof Element) {
        return node;
    }
    return node.parentElement;
}

function row_id(row: Element): number {
    return Number(row.getAttribute("data-message-id"));
}

function content_element(row: Element): Element | null {
    return row.querySelector(CONTENT_SELECTOR);
}

// First selected range start through last selected range end.
// Firefox before version 147 splits a selection into several ranges
// around `user-select: none` elements.
function selection_extent_range(selection: Selection): Range {
    const first = selection.getRangeAt(0);
    if (selection.rangeCount === 1) {
        return first;
    }
    const last = selection.getRangeAt(selection.rangeCount - 1);
    const extent = document.createRange();
    extent.setStart(first.startContainer, first.startOffset);
    extent.setEnd(last.endContainer, last.endOffset);
    return extent;
}

function selection_covers_message_content(row: Element, range: Range): boolean {
    // A hidden message, from a muted user, has no content shown.
    return range.intersectsNode(content_element(row) ?? row);
}

// "end" when the selection starts after the previous message's
// content, such as on a /me message's sender, and ends in the middle
// of this message; "start" when it begins inside the content.
function bookend_ellipsis_side(range: Range, content: Element): RangeContainer {
    return range.isPointInRange(content, 0) ? "end" : "start";
}

// Drops a first or last row whose content is outside the selection.
function drop_unselected_bookend_rows(copy_rows: Element[], selection: Selection): void {
    const range = selection_extent_range(selection);
    const first = copy_rows[0];
    if (first !== undefined && !selection_covers_message_content(first, range)) {
        copy_rows.shift();
    }
    const last = copy_rows.at(-1);
    if (last !== undefined && !selection_covers_message_content(last, range)) {
        copy_rows.pop();
    }
}

// The HTML of the selected part of the first or last message's
// content, with an ellipsis where it is cut.
function get_html_for_bookend_message_content(
    type: RangeContainer,
    original_content: Element,
    selected_content: Element,
): string {
    // A /me message goes in a <div>, so that it is on lines of its
    // own when pasted.
    if (selected_content.classList.contains("message-status-text")) {
        return `<div>${selected_content.outerHTML}</div>`;
    }
    if (selected_content.innerHTML.trim() === original_content.innerHTML.trim()) {
        return selected_content.innerHTML;
    }
    // The ellipsis goes inside the cut paragraph, so that turndown
    // keeps it on the same line as the text.
    const ellipsis = document.createElement("span");
    ellipsis.textContent = "...";
    if (type === "start") {
        const first_child = selected_content.firstElementChild;
        if (first_child?.tagName === "P") {
            first_child.prepend(ellipsis);
        } else {
            selected_content.prepend(ellipsis);
        }
    } else {
        const last_child = selected_content.lastElementChild;
        if (last_child?.tagName === "P") {
            last_child.append(ellipsis);
        } else {
            selected_content.append(ellipsis);
        }
    }
    return selected_content.innerHTML;
}

function is_container_within_message_row(selection: Selection, type: RangeContainer): boolean {
    const range = selection.getRangeAt(type === "start" ? 0 : selection.rangeCount - 1);
    const container = type === "start" ? range.startContainer : range.endContainer;
    return (get_nearest_html_element(container)?.closest(ROW_SELECTOR) ?? null) !== null;
}

// For Firefox's several ranges, the first and last messages are
// copied whole.
function maybe_expand_selection_for_first_and_last_messages(
    copy_rows: Element[],
    selection: Selection,
): void {
    if (selection.rangeCount <= 1 || copy_rows.length <= 1) {
        return;
    }
    // Only an end inside a message moves, so that a selection that
    // starts on a recipient line keeps it.
    const start_content = copy_rows[0] ? content_element(copy_rows[0]) : null;
    if (is_container_within_message_row(selection, "start") && start_content !== null) {
        selection.getRangeAt(0).setStartBefore(start_content);
    }
    const end_row = copy_rows.at(-1);
    const end_content = end_row ? content_element(end_row) : null;
    if (is_container_within_message_row(selection, "end") && end_content !== null) {
        selection.getRangeAt(selection.rangeCount - 1).setEndAfter(end_content);
    }
}

function html_to_nodes(html: string): Node[] {
    const template = document.createElement("template");
    template.innerHTML = html;
    return [...template.content.childNodes];
}

function construct_recipient_header(message: Message, context: CopyContext): HTMLElement {
    const date_text = context.recipient_date(message.id);
    const paragraph = document.createElement("p");
    paragraph.setAttribute("data-message-header-paragraph", "true");
    const strong = document.createElement("strong");
    strong.textContent = context.recipient_text(message);
    paragraph.append(strong);
    if (date_text !== "") {
        const date = document.createElement("span");
        date.textContent = ` | ${date_text}`;
        paragraph.append(date);
    }
    return paragraph;
}

// Fills the div with what to copy. Returns false when the selection
// covers no message content, for the browser to copy.
function construct_copy_div(
    div: HTMLElement,
    copy_rows: Element[],
    selection: Selection,
    context: CopyContext,
): boolean {
    drop_unselected_bookend_rows(copy_rows, selection);
    const first_row = copy_rows[0];
    const last_row = copy_rows.at(-1);
    if (first_row === undefined || last_row === undefined) {
        return false;
    }

    let first_message_html: string | undefined;
    let last_message_html: string | undefined;
    if (selection.rangeCount > 1) {
        maybe_expand_selection_for_first_and_last_messages(copy_rows, selection);
    } else {
        // Only the selected part of the first and last messages, which
        // Chrome's single range makes possible.
        const selected_contents = [
            ...selection.getRangeAt(0).cloneContents().querySelectorAll(CONTENT_SELECTOR),
        ];
        const first_content = content_element(first_row);
        const last_content = content_element(last_row);
        const first_selected = selected_contents[0];
        if (first_content !== null && first_selected !== undefined) {
            const side =
                selected_contents.length === 1
                    ? bookend_ellipsis_side(selection_extent_range(selection), first_content)
                    : "start";
            first_message_html = get_html_for_bookend_message_content(
                side,
                first_content,
                first_selected,
            );
        }
        const last_selected = selected_contents.at(-1);
        if (selected_contents.length > 1 && last_content !== null && last_selected !== undefined) {
            last_message_html = get_html_for_bookend_message_content(
                "end",
                last_content,
                last_selected,
            );
        }
    }

    const start_message = context.message(row_id(first_row));
    let previous_message = start_message;
    let should_include_start_recipient_header = false;
    for (const [i, row] of copy_rows.entries()) {
        const message = context.message(row_id(row));
        if (message === undefined) {
            continue;
        }
        let added_recipient_header = false;
        // Messages to several conversations get a recipient line for
        // each, the first one included.
        if (previous_message !== undefined && !same_recipient(previous_message, message)) {
            div.append(construct_recipient_header(message, context));
            should_include_start_recipient_header = true;
            added_recipient_header = true;
        }
        previous_message = message;

        let html = message.content;
        if (i === 0 && first_message_html !== undefined) {
            html = first_message_html;
        } else if (i === copy_rows.length - 1 && last_message_html !== undefined) {
            html = last_message_html;
        }
        let content = html_to_nodes(html);

        // A recipient line ends its own line; between messages to the
        // same conversation, an empty paragraph leaves a blank line
        // before the next sender.
        if (i > 0 && !added_recipient_header) {
            div.append(document.createElement("p"));
        }
        const sender = document.createElement("b");
        sender.textContent = `${message.sender_full_name}: `;
        div.append(sender);

        // A first paragraph goes in a <div>, so that the message starts
        // on the line after its sender, with no blank line.
        const first_node = content[0];
        if (first_node instanceof Element && first_node.tagName === "P") {
            const wrapper = document.createElement("div");
            wrapper.append(...first_node.childNodes);
            div.append(wrapper);
            content = content.slice(1);
        }
        div.append(...content);
    }

    if (should_include_start_recipient_header && start_message !== undefined) {
        div.prepend(construct_recipient_header(start_message, context));
    }
    return true;
}

function expand_range_based_on_katex_parent(
    selection_element: Element,
    is_range_start: boolean,
    range: Range,
): void {
    // A math block wins over the inline expression in it.
    const math_block = selection_element.closest(".katex-display");
    const math_expression = selection_element.closest(".katex");
    if (math_block !== null) {
        if (is_range_start) {
            range.setStart(math_block, 0);
        } else {
            // Its only child, the .katex.
            range.setEnd(math_block, 1);
        }
    } else if (math_expression !== null) {
        if (is_range_start) {
            range.setStart(math_expression, 0);
        } else {
            // Its two children, .katex-mathml and .katex-html.
            range.setEnd(math_expression, 2);
        }
    }
}

function improve_time_selection_range(range: Range): void {
    const start_time = get_nearest_html_element(range.startContainer)?.closest("time") ?? null;
    const end_time = get_nearest_html_element(range.endContainer)?.closest("time") ?? null;
    // Chrome drops the <time> and its wrapper from the copied HTML, so
    // the date's text goes in a <span data-datetime> that the paste
    // handler reads.
    const times = new Set([start_time, end_time]);
    for (const time of times) {
        const datetime = time?.getAttribute("datetime");
        const wrapper = time?.querySelector(".timestamp-content-wrapper");
        if (!datetime || !wrapper) {
            continue;
        }
        for (const child of wrapper.childNodes) {
            if (child.nodeType === Node.TEXT_NODE && child.nodeValue?.trim()) {
                const span = document.createElement("span");
                span.setAttribute("data-datetime", datetime);
                child.replaceWith(span);
                span.append(child);
                break;
            }
        }
    }
    if (start_time !== null) {
        range.setStartBefore(start_time);
    }
    if (end_time !== null) {
        range.setEndAfter(end_time);
    }
}

// A partly selected mention becomes the whole mention, so that it
// pastes as a mention rather than as broken syntax.
export function improve_mention_selection_range(range: Range): void {
    const start_mention =
        get_nearest_html_element(range.startContainer)?.closest(MENTION_SELECTOR) ?? null;
    const end_mention =
        get_nearest_html_element(range.endContainer)?.closest(MENTION_SELECTOR) ?? null;
    if (start_mention !== null) {
        range.setStartBefore(start_mention);
    }
    if (end_mention !== null) {
        range.setEndAfter(end_mention);
    }
}

// Pasting math needs KaTeX's annotation with the TeX, so a selection
// in math grows to whole expressions.
function improve_katex_selection_range(range: Range): void {
    const start_element = get_nearest_html_element(range.startContainer);
    const end_element = get_nearest_html_element(range.endContainer);
    if (
        start_element === null ||
        end_element === null ||
        (end_element.closest(".katex") === null && start_element.closest(".katex") === null)
    ) {
        return;
    }
    expand_range_based_on_katex_parent(start_element, true, range);
    expand_range_based_on_katex_parent(end_element, false, range);
}

// A selection inside one code block is copied in a code block of its
// language, to paste as one.
function maybe_update_range_for_code_blocks(range: Range, event: CopyEvent): boolean {
    const element = get_nearest_html_element(range.startContainer)?.parentElement;
    if (element?.nodeName !== "CODE") {
        return false;
    }
    const start = range.startContainer.parentElement?.closest(".codehilite");
    const end = range.endContainer.parentElement?.closest(".codehilite");
    if (!start || !end) {
        return false;
    }
    const clone = start.cloneNode(false);
    /* v8 ignore next -- @preserve cloneNode's type does not say that it keeps the element's. */
    if (!(clone instanceof HTMLElement)) {
        return false;
    }
    const pre = document.createElement("pre");
    const code = document.createElement("code");
    pre.append(code);
    code.append(range.cloneContents());
    clone.append(pre);
    event.clipboardData?.setData("text/html", clone.outerHTML);
    event.clipboardData?.setData("text", clone.textContent);
    return true;
}

// Elements that start on a line of their own, as they do on screen.
const PLAIN_TEXT_BLOCK_TAGS = new Set([
    "BLOCKQUOTE",
    "DIV",
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "H6",
    "HR",
    "LI",
    "OL",
    "PRE",
    "TABLE",
    "TR",
    "UL",
]);

function get_line_breaks_around(element: Element): {before: number; after: number} {
    if (element.tagName === "P") {
        // As compose_paste's rule for it, a recipient line sits on
        // the line above the first sender.
        if (element.getAttribute("data-message-header-paragraph") === "true") {
            return {before: 2, after: 1};
        }
        return {before: 2, after: 2};
    }
    if (PLAIN_TEXT_BLOCK_TAGS.has(element.tagName)) {
        return {before: 1, after: 1};
    }
    return {before: 0, after: 0};
}

// As the `white-space` rules for rendered messages.
function preserves_whitespace(element: Element, parent_preserves_whitespace: boolean): boolean {
    if (element.classList.contains("code-buttons-container")) {
        return false;
    }
    return (
        parent_preserves_whitespace ||
        element.tagName === "PRE" ||
        element.tagName === "CODE" ||
        element.classList.contains("stream-topic-inner") ||
        element.classList.contains("decorated-channel-name")
    );
}

// The text a reader sees in the copy div, for `text/plain`: blocks
// start on a line of their own, a paragraph is set apart by a blank
// line, and whitespace collapses except where it shows as it is.
export function get_plain_text_for_copy_div(copy_div: Element): string {
    let plain_text = "";
    // Line breaks to add before the next text. Where several block
    // boundaries meet with no text between them, the most that any
    // one of them needs, rather than their sum.
    let pending_line_breaks = 0;
    // Newlines that `plain_text` already ends with, from a <br> or the
    // last line of a code block.
    let trailing_line_breaks = 0;
    // Whether `plain_text` ends with the tab between two table cells.
    let ends_with_tab = false;
    let pending_space = false;

    function is_at_line_start(): boolean {
        return (
            plain_text === "" ||
            pending_line_breaks > 0 ||
            trailing_line_breaks > 0 ||
            ends_with_tab
        );
    }

    function request_line_breaks(count: number): void {
        if (count > 0) {
            pending_line_breaks = Math.max(pending_line_breaks, count);
            pending_space = false;
        }
    }

    function append(text: string): void {
        if (pending_line_breaks > trailing_line_breaks && plain_text !== "") {
            plain_text += "\n".repeat(pending_line_breaks - trailing_line_breaks);
            trailing_line_breaks = pending_line_breaks;
        } else if (pending_space) {
            plain_text += " ";
            trailing_line_breaks = 0;
        }
        pending_line_breaks = 0;
        pending_space = false;

        plain_text += text;
        ends_with_tab = text.endsWith("\t");
        let text_trailing_line_breaks = 0;
        while (text.at(-1 - text_trailing_line_breaks) === "\n") {
            text_trailing_line_breaks += 1;
        }
        if (text_trailing_line_breaks === text.length) {
            // Only newlines, such as a <br>, join those already at
            // the end.
            trailing_line_breaks += text_trailing_line_breaks;
        } else {
            trailing_line_breaks = text_trailing_line_breaks;
        }
    }

    function append_collapsible_text(text: string): void {
        let collapsed_text = text.replaceAll(/[\t\n\r ]+/g, " ");
        if (collapsed_text.startsWith(" ")) {
            // Whitespace at the start of a line goes, as in the
            // browser.
            pending_space ||= !is_at_line_start();
            collapsed_text = collapsed_text.slice(1);
        }
        if (collapsed_text === "") {
            return;
        }
        if (collapsed_text.endsWith(" ")) {
            append(collapsed_text.slice(0, -1));
            pending_space = true;
        } else {
            append(collapsed_text);
        }
    }

    function append_children(parent: Node, parent_preserves_whitespace: boolean): void {
        for (const child of parent.childNodes) {
            if (child.nodeType === Node.TEXT_NODE) {
                const text = child.nodeValue ?? "";
                if (!parent_preserves_whitespace) {
                    append_collapsible_text(text);
                } else if (text !== "") {
                    append(text);
                }
            } else if (child instanceof Element) {
                if (child.tagName === "BR") {
                    pending_space = false;
                    append("\n");
                    continue;
                }
                if (child.matches(EMOJI_IMAGE_SELECTOR)) {
                    append_collapsible_text(child.getAttribute("alt") ?? "");
                    continue;
                }
                const line_breaks = get_line_breaks_around(child);
                request_line_breaks(line_breaks.before);
                append_children(child, preserves_whitespace(child, parent_preserves_whitespace));
                request_line_breaks(line_breaks.after);
                if (
                    (child.tagName === "TD" || child.tagName === "TH") &&
                    child.nextElementSibling !== null
                ) {
                    pending_space = false;
                    append("\t");
                }
            }
        }
    }

    append_children(copy_div, false);
    return plain_text;
}

type SelectionAnalysis = {
    start_row: Element | undefined;
    end_row: Element | undefined;
    // Whether the selection surely covers more than one message.
    skip_same_row_check: boolean;
};

// The first and last messages the selection touches. An end outside a
// message, such as on a recipient line or below the feed, moves to the
// nearest message inside the selection.
export function analyze_selection(selection: Selection, feed: Element): SelectionAnalysis {
    const rows = [...feed.querySelectorAll(ROW_SELECTOR)];
    let start_row: Element | undefined;
    let end_row: Element | undefined;
    let skip_same_row_check = false;
    for (let i = 0; i < selection.rangeCount; i += 1) {
        const range = selection.getRangeAt(i);
        if (!feed.contains(range.startContainer)) {
            // Parts of the selection outside the feed.
            continue;
        }
        const range_rows = rows.filter((row) => range.intersectsNode(row));
        const range_start =
            get_nearest_html_element(range.startContainer)?.closest(ROW_SELECTOR) ?? undefined;
        const range_end = feed.contains(range.endContainer)
            ? (get_nearest_html_element(range.endContainer)?.closest(ROW_SELECTOR) ?? undefined)
            : undefined;
        const first = range_start ?? range_rows[0];
        const last = range_end ?? range_rows.at(-1);
        if (first === undefined || last === undefined) {
            continue;
        }
        start_row ??= first;
        end_row = last;
        if (range_start === undefined || range_end === undefined) {
            skip_same_row_check = true;
        }
    }
    return {start_row, end_row, skip_same_row_check};
}

// The messages, first to last, whose content the selection covers any
// part of.
export function selected_message_ids(selection: Selection, feed: Element): number[] {
    if (selection.isCollapsed || selection.rangeCount === 0) {
        return [];
    }
    const {start_row, end_row} = analyze_selection(selection, feed);
    if (start_row === undefined || end_row === undefined) {
        return [];
    }
    const rows = [...feed.querySelectorAll(ROW_SELECTOR)];
    const selected = rows.slice(rows.indexOf(start_row), rows.indexOf(end_row) + 1);
    drop_unselected_bookend_rows(selected, selection);
    return selected.map((row) => row_id(row));
}

// Handles a copy in the feed. Returns false to leave it to the browser.
export function copy_handler(event: CopyEvent, feed: Element, context: CopyContext): boolean {
    const selection = window.getSelection();
    if (selection === null || selection.rangeCount === 0) {
        return false;
    }
    const {start_row, end_row, skip_same_row_check} = analyze_selection(selection, feed);
    if (start_row === undefined || end_row === undefined) {
        return false;
    }
    const rows = [...feed.querySelectorAll(ROW_SELECTOR)];
    const start_index = rows.indexOf(start_row);
    const end_index = rows.indexOf(end_row);
    if (start_index > end_index) {
        return false;
    }

    if (!skip_same_row_check && start_row === end_row) {
        // Within one message, the browser copies, with each range
        // widened to whole mentions, timestamps and math.
        let custom_handle_copy = false;
        for (let i = 0; i < selection.rangeCount; i += 1) {
            const range = selection.getRangeAt(i);
            improve_time_selection_range(range);
            improve_mention_selection_range(range);
            improve_katex_selection_range(range);
            if (maybe_update_range_for_code_blocks(range, event)) {
                custom_handle_copy = true;
            }
        }
        if (!custom_handle_copy) {
            show_selected_quotes_for_copy(selection);
        }
        return custom_handle_copy;
    }

    const div = document.createElement("div");
    if (!construct_copy_div(div, rows.slice(start_index, end_index + 1), selection, context)) {
        return false;
    }
    event.clipboardData?.setData("text/html", div.innerHTML.trim());
    event.clipboardData?.setData("text/plain", get_plain_text_for_copy_div(div).trim());
    return true;
}

// Listens for copies of the feed's messages, until the returned
// function runs.
export function install_copy_handler(feed: Element, context: CopyContext): () => void {
    const on_copy = (event: ClipboardEvent): void => {
        if (copy_handler(event, feed, context)) {
            event.preventDefault();
        }
    };
    document.addEventListener("copy", on_copy);
    return () => {
        document.removeEventListener("copy", on_copy);
    };
}
