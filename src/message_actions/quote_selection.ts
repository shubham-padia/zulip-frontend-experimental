// What quoting and forwarding take from the user's selection: the
// selected part of a message, as Markdown, or several messages, as the
// web app's get_highlighted_selection and get_message_selection in
// compose_reply.ts (Apache-2.0).

import type {PasteConverterContext} from "../compose/compose_paste.ts";
import {paste_handler_converter} from "../compose/compose_paste.ts";
import {
    improve_mention_selection_range,
    selected_message_ids,
} from "../message_feed/copy_messages.ts";

// The element without its children, with its tag and attributes.
function shallow_clone(element: Element): Element {
    const clone = document.createElement(element.tagName);
    for (const attribute of element.attributes) {
        clone.setAttribute(attribute.name, attribute.value);
    }
    return clone;
}

// The range's HTML; inside a code block or list, with the two
// elements around it, so that the converter keeps that structure.
function range_html(range: Range, content: Element): string {
    const container = document.createElement("div");
    const ancestor =
        range.commonAncestorContainer instanceof Element
            ? range.commonAncestorContainer
            : range.commonAncestorContainer.parentElement;
    if (ancestor === null || ancestor === content || !content.contains(ancestor)) {
        container.append(range.cloneContents());
        return container.innerHTML;
    }
    const parent = ancestor.parentElement;
    const inner = shallow_clone(ancestor);
    inner.append(range.cloneContents());
    if (parent === null || parent === content) {
        container.append(inner);
    } else {
        const outer = shallow_clone(parent);
        outer.append(inner);
        container.append(outer);
    }
    return container.innerHTML;
}

// The part of the range that lies in the element, or undefined where
// they do not meet.
function range_within(range: Range, element: Element): Range | undefined {
    if (!range.intersectsNode(element)) {
        return undefined;
    }
    const within = document.createRange();
    within.selectNodeContents(element);
    if (within.compareBoundaryPoints(Range.START_TO_START, range) < 0) {
        within.setStart(range.startContainer, range.startOffset);
    }
    if (within.compareBoundaryPoints(Range.END_TO_END, range) > 0) {
        within.setEnd(range.endContainer, range.endOffset);
    }
    return within;
}

// The Markdown of the selected part of the message's content.
function selection_markdown(
    selection: Selection,
    content: Element,
    context: PasteConverterContext,
): string {
    const parts: string[] = [];
    for (let index = 0; index < selection.rangeCount; index += 1) {
        const range = range_within(selection.getRangeAt(index), content);
        if (range !== undefined) {
            improve_mention_selection_range(range);
            parts.push(paste_handler_converter(range_html(range, content), context));
        }
    }
    return parts.join("\n").trim();
}

// The messages to quote or forward, or the part of one, as Markdown.
export type QuoteTarget = {message_ids: readonly number[]; markdown?: string | undefined};

// What the user's selection would quote: the part of the one message
// it is in, or each message it covers, or undefined without a
// selection in the feed. A selection of only a sender's name, say,
// quotes the whole message.
export function selected_quote_target(
    context: PasteConverterContext,
    selection: Selection | null = window.getSelection(),
): QuoteTarget | undefined {
    // The app shows one feed at a time.
    const feed = document.querySelector(".message-feed");
    if (selection === null || feed === null || selection.toString() === "") {
        return undefined;
    }
    const message_ids = selected_message_ids(selection, feed);
    const [message_id, ...others] = message_ids;
    if (message_id === undefined) {
        return undefined;
    }
    if (others.length > 0) {
        return {message_ids};
    }
    const content = feed.querySelector(
        `:scope .message-row[data-message-id="${CSS.escape(String(message_id))}"] .message-content`,
    );
    const markdown = content === null ? "" : selection_markdown(selection, content, context);
    return {message_ids, markdown: markdown === "" ? undefined : markdown};
}

export type QuoteMenuTarget = {
    kind: "message" | "selection" | "selected_messages";
    target: QuoteTarget;
    // Whether the keyboard shortcuts, which act on the selection
    // wherever it is, do the same as the menu.
    hotkeys_agree: boolean;
};

// What the menu of a message quotes, as get_quote_menu_selection: the
// selection, if it covers the message, else the message.
export function quote_menu_target(
    message_id: number,
    selected: QuoteTarget | undefined,
): QuoteMenuTarget {
    if (selected?.message_ids.includes(message_id) !== true) {
        return {
            kind: "message",
            target: {message_ids: [message_id]},
            hotkeys_agree: selected === undefined,
        };
    }
    if (selected.message_ids.length > 1) {
        return {kind: "selected_messages", target: selected, hotkeys_agree: true};
    }
    return {
        kind: selected.markdown === undefined ? "message" : "selection",
        target: selected,
        hotkeys_agree: true,
    };
}
