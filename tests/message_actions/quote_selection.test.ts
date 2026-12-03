import {afterEach, describe, expect, it} from "vitest";

import {message_selection_markdown} from "../../src/message_actions/quote_selection.ts";

const context = {
    user_full_name: () => undefined,
    group_name: () => undefined,
    linkifiers: [],
};

function message_row(id: number, html: string): HTMLElement {
    const row = document.createElement("div");
    row.className = "message-row";
    row.dataset["messageId"] = String(id);
    const content = document.createElement("div");
    content.className = "rendered-markdown message-content";
    content.innerHTML = html;
    row.append(content);
    document.body.append(row);
    return content;
}

function select(start: Node, start_offset: number, end: Node, end_offset: number): void {
    const range = document.createRange();
    range.setStart(start, start_offset);
    range.setEnd(end, end_offset);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
}

afterEach(() => {
    window.getSelection()!.removeAllRanges();
    document.body.replaceChildren();
});

describe("message_selection_markdown", () => {
    it("converts a selection inside the message to Markdown", () => {
        const content = message_row(1, "<p>Hello <strong>bold</strong> world</p>");
        const paragraph = content.querySelector("p")!;
        select(paragraph.firstChild!, 6, paragraph.lastChild!, 6);
        expect(message_selection_markdown(1, context)).toBe("**bold** world");
    });

    it("keeps a code block's structure", () => {
        const content = message_row(
            1,
            '<div class="codehilite"><pre><code>a = 1\nb = 2\n</code></pre></div>',
        );
        const code = content.querySelector("code")!;
        select(code.firstChild!, 0, code.firstChild!, 11);
        expect(message_selection_markdown(1, context)).toBe("```\na = 1\nb = 2\n```");
    });

    it("is undefined for no selection, another message, or one past the message", () => {
        const first = message_row(1, "<p>One</p>");
        const second = message_row(2, "<p>Two</p>");
        expect(message_selection_markdown(1, context)).toBeUndefined();
        window.getSelection()!.selectAllChildren(second);
        expect(message_selection_markdown(1, context)).toBeUndefined();
        select(first.firstChild!.firstChild!, 0, second.firstChild!.firstChild!, 2);
        expect(message_selection_markdown(1, context)).toBeUndefined();
    });
});
