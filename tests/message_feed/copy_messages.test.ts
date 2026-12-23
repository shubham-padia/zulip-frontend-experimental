// @vitest-environment jsdom

import {describe, expect, it} from "vitest";

import type {CopyContext} from "../../src/message_feed/copy_messages.ts";
import {copy_handler, get_plain_text_for_copy_div} from "../../src/message_feed/copy_messages.ts";
import type {Message} from "../../src/state/types.ts";
import {make_channel_message} from "../fixtures/example_message.ts";

// As zulip/zulip's web/tests/copy_messages.test.cjs and
// web/e2e-tests/copy-messages.test.ts (Apache-2.0).

function get_plain_text(copy_div_html: string): string {
    const copy_div = document.createElement("div");
    copy_div.innerHTML = copy_div_html;
    return get_plain_text_for_copy_div(copy_div);
}

describe("get_plain_text_for_copy_div", () => {
    it("separates messages from one recipient", () => {
        const copy_div_html =
            '<b>Desdemona: </b><div>See the <a href="https://zulip.com/help">docs</a>.</div>' +
            '<p></p><b>Desdemona: </b><div>Hello <span class="user-mention silent" data-user-id="8">Cordelia</span></div>\n' +
            "<p>Second paragraph</p>";
        expect(get_plain_text(copy_div_html)).toBe(
            "Desdemona:\nSee the docs.\n\nDesdemona:\nHello Cordelia\n\nSecond paragraph",
        );
    });

    it("puts recipient lines above their messages", () => {
        const copy_div_html =
            '<p data-message-header-paragraph="true"><strong>Verona &gt; copy-paste-topic #1</strong><span> | Today</span></p>' +
            "<b>Desdemona: </b><div>copy paste test B</div>" +
            '<p data-message-header-paragraph="true"><strong>Verona &gt; copy-paste-topic #2</strong><span> | Today</span></p>' +
            "<b>Desdemona: </b><div>copy paste test C</div>";
        expect(get_plain_text(copy_div_html)).toBe(
            "Verona > copy-paste-topic #1 | Today\n" +
                "Desdemona:\ncopy paste test B\n\n" +
                "Verona > copy-paste-topic #2 | Today\n" +
                "Desdemona:\ncopy paste test C",
        );
    });

    it("puts blocks on lines of their own", () => {
        const copy_div_html =
            "<div>line one<br>\nline two</div>\n" +
            "<ul>\n<li>item one</li>\n<li>item two</li>\n</ul>\n" +
            "<blockquote>\n<p>quoted</p>\n</blockquote>\n" +
            "<h1>Heading</h1>\n" +
            "<p>After the heading</p>";
        expect(get_plain_text(copy_div_html)).toBe(
            "line one\nline two\nitem one\nitem two\n\nquoted\n\nHeading\n\nAfter the heading",
        );
    });

    it("collapses whitespace except where it shows", () => {
        const copy_div_html =
            "<p>collapsed   spaces\nand <code>inline  code</code> and " +
            '<a class="stream-topic" href="#narrow/channel/9-two-spaces">' +
            '<span class="decorated-channel-name">two  spaces</span></a></p>';
        expect(get_plain_text(copy_div_html)).toBe(
            "collapsed spaces and inline  code and two  spaces",
        );
    });

    it("keeps code blocks as they are", () => {
        const copy_div_html =
            "<p>Hamlet once said</p>\n" +
            '<div class="codehilite" data-code-language="Python"><pre>' +
            '<div class="code-buttons-container">\n    <span role="button"></span></div>' +
            '<span></span><code><span class="k">def</span> <span class="nf">func</span><span class="p">():</span>\n' +
            '    <span class="n">x</span> <span class="o">=</span> <span class="mi">1</span>\n' +
            "\n" +
            '    <span class="n">y</span> <span class="o">=</span> <span class="mi">2</span>\n' +
            "</code></pre></div>\n" +
            "<p>And all was good.</p>";
        expect(get_plain_text(copy_div_html)).toBe(
            "Hamlet once said\n\ndef func():\n    x = 1\n\n    y = 2\n\nAnd all was good.",
        );
    });

    it("separates table cells with tabs", () => {
        const copy_div_html =
            "<table>\n<thead>\n<tr>\n<th>Name</th>\n<th>Role</th>\n</tr>\n</thead>\n" +
            "<tbody>\n<tr>\n<td>Desdemona</td>\n<td>Owner</td>\n</tr>\n</tbody>\n</table>";
        expect(get_plain_text(copy_div_html)).toBe("Name\tRole\nDesdemona\tOwner");
    });
});

const letters = ["A", "B", "C", "D", "E"];

// Messages A and B in one topic, and C, D and E in another, as the
// web app's end-to-end test has them.
const messages = new Map<number, Message>(
    letters.map((letter, index) => [
        index + 1,
        make_channel_message({
            id: index + 1,
            stream_id: 1,
            topic: index < 2 ? "copy-paste-topic #1" : "copy-paste-topic #2",
            sender_full_name: "Desdemona",
            content: `<p>copy paste test ${letter}</p>`,
        }),
    ]),
);

const context: CopyContext = {
    message: (message_id) => messages.get(message_id),
    recipient_text: (message) => (message.type === "stream" ? `Verona > ${message.topic}` : ""),
    recipient_date: () => "Today",
};

function make_feed(): HTMLElement {
    const feed = document.createElement("div");
    const blocks: [string, number[]][] = [
        ["copy-paste-topic #1", [1, 2]],
        ["copy-paste-topic #2", [3, 4, 5]],
    ];
    for (const [topic, ids] of blocks) {
        const block = document.createElement("section");
        block.className = "recipient-block";
        block.innerHTML =
            `<div class="recipient-header"><a>${topic}</a>` +
            '<button class="recipient-header-date">Today</button></div>';
        for (const id of ids) {
            const row = document.createElement("div");
            row.className = "message-row";
            row.dataset["messageId"] = String(id);
            row.innerHTML =
                '<span class="message-sender">Desdemona</span>' +
                '<div class="message-body"><div class="rendered-markdown message-content">' +
                (messages.get(id)?.content ?? "") +
                "</div></div>";
            block.append(row);
        }
        feed.append(block);
    }
    document.body.replaceChildren(feed);
    return feed;
}

function content_of(feed: HTMLElement, id: number): Element {
    const content = feed.querySelector(
        `[data-message-id="${CSS.escape(String(id))}"] .message-content`,
    );
    if (content === null) {
        throw new Error(`No message ${id}`);
    }
    return content;
}

type Copied = {handled: boolean; html: string; text: string};

function copy(range: Range, feed: HTMLElement): Copied {
    const selection = window.getSelection();
    if (selection === null) {
        throw new Error("No selection");
    }
    selection.removeAllRanges();
    selection.addRange(range);
    const data = new Map<string, string>();
    const handled = copy_handler(
        {
            clipboardData: {
                setData(format, value) {
                    data.set(format, value);
                },
            },
        },
        feed,
        context,
    );
    return {handled, html: data.get("text/html") ?? "", text: data.get("text/plain") ?? ""};
}

function copy_messages(start: number, end: number): Copied {
    const feed = make_feed();
    const range = document.createRange();
    range.setStartBefore(content_of(feed, start));
    range.setEndAfter(content_of(feed, end));
    return copy(range, feed);
}

function copied_lines(html: string): string[] {
    const body = new DOMParser().parseFromString(html, "text/html").body;
    return [...body.children]
        .map((element) => element.textContent.trim())
        .filter((line) => line !== "");
}

describe("copy_handler", () => {
    it("leaves a single message to the browser", () => {
        expect(copy_messages(3, 3).handled).toBe(false);
        expect(copy_messages(5, 5).handled).toBe(false);
    });

    it("copies messages from one topic with their senders", () => {
        const copied = copy_messages(3, 5);
        expect(copied.handled).toBe(true);
        expect(copied_lines(copied.html)).toEqual([
            "Desdemona:",
            "copy paste test C",
            "Desdemona:",
            "copy paste test D",
            "Desdemona:",
            "copy paste test E",
        ]);
    });

    it("adds recipient lines across topics", () => {
        expect(copied_lines(copy_messages(2, 3).html)).toEqual([
            "Verona > copy-paste-topic #1 | Today",
            "Desdemona:",
            "copy paste test B",
            "Verona > copy-paste-topic #2 | Today",
            "Desdemona:",
            "copy paste test C",
        ]);
        expect(copied_lines(copy_messages(1, 3).html)).toEqual([
            "Verona > copy-paste-topic #1 | Today",
            "Desdemona:",
            "copy paste test A",
            "Desdemona:",
            "copy paste test B",
            "Verona > copy-paste-topic #2 | Today",
            "Desdemona:",
            "copy paste test C",
        ]);
    });

    it("copies plain text too", () => {
        expect(copy_messages(1, 2).text.split("\n")).toEqual([
            "Desdemona:",
            "copy paste test A",
            "",
            "Desdemona:",
            "copy paste test B",
        ]);
        expect(copy_messages(2, 3).text.split("\n")).toEqual([
            "Verona > copy-paste-topic #1 | Today",
            "Desdemona:",
            "copy paste test B",
            "",
            "Verona > copy-paste-topic #2 | Today",
            "Desdemona:",
            "copy paste test C",
        ]);
    });

    it("marks where a partly selected message is cut", () => {
        const feed = make_feed();
        const range = document.createRange();
        const start_text = content_of(feed, 3).querySelector("p")?.firstChild;
        const end_text = content_of(feed, 4).querySelector("p")?.firstChild;
        if (!(start_text instanceof Text) || !(end_text instanceof Text)) {
            throw new TypeError("Expected text");
        }
        range.setStart(start_text, 5);
        range.setEnd(end_text, end_text.length - 2);
        expect(copied_lines(copy(range, feed).html)).toEqual([
            "Desdemona:",
            "...paste test C",
            "Desdemona:",
            "copy paste test...",
        ]);
    });

    it("starts at the first message after a recipient line", () => {
        const feed = make_feed();
        const header = feed.querySelectorAll(".recipient-header")[1];
        if (header === undefined) {
            throw new Error("No header");
        }
        const range = document.createRange();
        range.setStartBefore(header);
        range.setEndAfter(content_of(feed, 3));
        const copied = copy(range, feed);
        expect(copied.handled).toBe(true);
        expect(copied_lines(copied.html)).toEqual(["Desdemona:", "copy paste test C"]);
    });
});
