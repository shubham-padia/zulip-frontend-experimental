// @vitest-environment jsdom

import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {
    quote_menu_target,
    selected_quote_target,
} from "../../src/message_actions/quote_selection.ts";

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

    it("is undefined without a selection", () => {
        message_row(1, "<p>One</p>");
        expect(selected_quote_target(context)).toBeUndefined();
    });
});

describe("quote_menu_target", () => {
    it("takes the selection only if it covers the message", () => {
        const both = {message_ids: [1, 2]};
        expect(quote_menu_target(1, undefined)).toEqual({
            kind: "message",
            target: {message_ids: [1]},
            hotkeys_agree: true,
        });
        expect(quote_menu_target(2, both)).toEqual({
            kind: "selected_messages",
            target: both,
            hotkeys_agree: true,
        });
        expect(quote_menu_target(3, both)).toEqual({
            kind: "message",
            target: {message_ids: [3]},
            hotkeys_agree: false,
        });
        expect(quote_menu_target(1, {message_ids: [1], markdown: "One"}).kind).toBe("selection");
    });
});
