// @vitest-environment jsdom

import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {
    get_quote_menu_selection,
    selected_quote_target,
} from "../../src/message_actions/quote_selection.ts";
import {process_file_links} from "../../src/rendered_markdown/file_chips.ts";

const context = {
    user_full_name: () => undefined,
    group_name: () => undefined,
    linkifiers: [],
};

let feed: HTMLElement;

beforeEach(() => {
    feed = document.createElement("div");
    feed.className = "message-feed";
    document.body.append(feed);
});

function message_row(id: number, html: string): HTMLElement {
    const row = document.createElement("div");
    row.className = "message-row";
    row.dataset["messageId"] = String(id);
    const content = document.createElement("div");
    content.className = "rendered-markdown message-content";
    content.innerHTML = html;
    row.append(content);
    feed.append(row);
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

describe("selected_quote_target", () => {
    it("takes a file's name as text, as in a link without a chip", () => {
        const template = document.createElement("template");
        template.innerHTML = '<p><a href="/user_uploads/2/a.pdf">a.pdf</a></p>';
        process_file_links(template.content, (href) => href);
        const content = message_row(1, template.innerHTML);
        const link = content.querySelector(".file-chip")!;
        const name = [...link.childNodes].find((node) => node.nodeType === Node.TEXT_NODE);
        select(name!, 0, name!, 5);
        expect(selected_quote_target(context)).toEqual({message_ids: [1], markdown: "a.pdf"});
    });

    it("converts a selection inside the message to Markdown", () => {
        const content = message_row(1, "<p>Hello <strong>bold</strong> world</p>");
        const paragraph = content.querySelector("p")!;
        select(paragraph.firstChild!, 6, paragraph.lastChild!, 6);
        expect(selected_quote_target(context)).toEqual({
            message_ids: [1],
            markdown: "**bold** world",
        });
    });

    it("keeps a code block's structure", () => {
        const content = message_row(
            1,
            '<div class="codehilite"><pre><code>a = 1\nb = 2\n</code></pre></div>',
        );
        const code = content.querySelector("code")!;
        select(code.firstChild!, 0, code.firstChild!, 11);
        expect(selected_quote_target(context)?.markdown).toBe("```\na = 1\nb = 2\n```");
    });

    it("keeps where a list starts to count", () => {
        const content = message_row(1, '<ol start="3"><li>three</li><li>four</li></ol>');
        const [first, second] = content.querySelectorAll("li");
        select(first!.firstChild!, 0, second!.firstChild!, 4);
        expect(selected_quote_target(context)?.markdown).toBe("3. three\n4. four");
    });

    it("leaves out what is past the message, as after a triple click", () => {
        const first = message_row(1, "<p>One</p>");
        const second = message_row(2, "<p>Two</p>");
        select(first.firstChild!.firstChild!, 0, second.parentElement!, 0);
        expect(selected_quote_target(context)).toEqual({message_ids: [1], markdown: "One"});
    });

    it("takes each message that the selection covers", () => {
        const first = message_row(1, "<p>One</p>");
        message_row(2, "<p>Two</p>");
        const third = message_row(3, "<p>Three</p>");
        select(first.firstChild!.firstChild!, 1, third.firstChild!.firstChild!, 2);
        expect(selected_quote_target(context)).toEqual({message_ids: [1, 2, 3]});
    });

    // Firefox can select several parts of a page.
    it("leaves out selected parts outside the message", () => {
        const content = message_row(1, "<p>One two</p>");
        const date = document.createElement("p");
        date.textContent = "Today";
        feed.prepend(date);
        const text = content.querySelector("p")!.firstChild!;
        select(text, 0, text, 3);
        const selection = window.getSelection()!;
        const outside = document.createRange();
        outside.selectNodeContents(date);
        const ranges = [outside, selection.getRangeAt(0)];
        const range_count = vi.spyOn(selection, "rangeCount", "get").mockReturnValue(2);
        const get_range = vi
            .spyOn(selection, "getRangeAt")
            .mockImplementation((index) => ranges[index]!);
        expect(selected_quote_target(context, selection)).toEqual({
            message_ids: [1],
            markdown: "One",
        });
        range_count.mockRestore();
        get_range.mockRestore();
    });

    it("is undefined without a selection in a message", () => {
        message_row(1, "<p>One</p>");
        expect(selected_quote_target(context)).toBeUndefined();
        const date = document.createElement("p");
        date.textContent = "Today";
        feed.append(date);
        select(date.firstChild!, 0, date.firstChild!, 5);
        expect(selected_quote_target(context)).toBeUndefined();
    });
});

describe("get_quote_menu_selection", () => {
    it("takes the selection only if it covers the message", () => {
        const both = {message_ids: [1, 2]};
        expect(get_quote_menu_selection(1, undefined)).toEqual({
            kind: "message",
            target: {message_ids: [1]},
            hotkeys_agree: true,
        });
        expect(get_quote_menu_selection(2, both)).toEqual({
            kind: "selected_messages",
            target: both,
            hotkeys_agree: true,
        });
        expect(get_quote_menu_selection(3, both)).toEqual({
            kind: "message",
            target: {message_ids: [3]},
            hotkeys_agree: false,
        });
        expect(get_quote_menu_selection(1, {message_ids: [1], markdown: "One"}).kind).toBe(
            "selection",
        );
    });
});
