// The part of a message that the user selected, as Markdown, for the
// message menu's "Quote selection" and "Forward selection", as the
// web app's get_message_selection in compose_reply.ts (Apache-2.0).

import type {PasteConverterContext} from "../compose/compose_paste.ts";
import {paste_handler_converter} from "../compose/compose_paste.ts";
import {improve_mention_selection_range} from "../message_feed/copy_messages.ts";

function message_content(node: Node): Element | null {
    const element = node instanceof Element ? node : node.parentElement;
    return element?.closest(".message-row .message-content") ?? null;
}

function message_id_of(content: Element): number | undefined {
    const id = content.closest(".message-row")?.getAttribute("data-message-id");
    return id === null || id === undefined ? undefined : Number(id);
}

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

// The Markdown of the selection, where it lies within the content of
// the message, else undefined, as for no selection or one that goes
// past the message.
export function message_selection_markdown(
    message_id: number,
    context: PasteConverterContext,
    selection: Selection | null = window.getSelection(),
): string | undefined {
    if (selection === null || selection.isCollapsed || selection.rangeCount === 0) {
        return undefined;
    }
    const parts: string[] = [];
    for (let index = 0; index < selection.rangeCount; index += 1) {
        const range = selection.getRangeAt(index).cloneRange();
        improve_mention_selection_range(range);
        const content = message_content(range.startContainer);
        if (
            content === null ||
            message_content(range.endContainer) !== content ||
            message_id_of(content) !== message_id
        ) {
            return undefined;
        }
        parts.push(paste_handler_converter(range_html(range, content), context));
    }
    const markdown = parts.join("\n").trim();
    return markdown === "" ? undefined : markdown;
}
