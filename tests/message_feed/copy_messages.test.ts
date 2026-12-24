// @vitest-environment jsdom

import {afterEach, describe, expect, it, vi} from "vitest";

import type {CopyContext} from "../../src/message_feed/copy_messages.ts";
import {
    copy_context,
    copy_handler,
    get_plain_text_for_copy_div,
    install_copy_handler,
    selected_message_ids,
} from "../../src/message_feed/copy_messages.ts";
import type {Message} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";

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

    it("names emoji", () => {
        const emoji = (name: string): string => `<img class="emoji" alt=":${name}:" src="/x.png">`;
        expect(get_plain_text(`<p>Hi ${emoji("wave")} all${emoji("tada")}</p>`)).toBe(
            "Hi :wave: all:tada:",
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

function copy(range: Range, feed: HTMLElement, copy_from = context): Copied {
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
        copy_from,
    );
    return {handled, html: data.get("text/html") ?? "", text: data.get("text/plain") ?? ""};
}

function copy_messages(start: number, end: number): Copied {
    return copy_messages_of(make_feed(), start, end);
}

function copy_messages_of(feed: HTMLElement, start: number, end: number): Copied {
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

// Sets the content of one message of the feed.
function show_content(feed: HTMLElement, id: number, html: string): Element {
    const content = content_of(feed, id);
    content.innerHTML = html;
    return content;
}

function text_in(element: Element | null | undefined): Text {
    const text = element?.firstChild;
    if (!(text instanceof Text)) {
        throw new TypeError("Expected text");
    }
    return text;
}

// The part of a message that is selected once the browser copies it.
function selected_html(): string {
    const fragment = window.getSelection()?.getRangeAt(0).cloneContents();
    const div = document.createElement("div");
    div.append(...(fragment?.childNodes ?? []));
    return div.innerHTML;
}

describe("a selection within one message", () => {
    it("grows to whole mentions", () => {
        const feed = make_feed();
        const content = show_content(
            feed,
            3,
            '<p><span class="user-mention" data-user-id="8">@King Hamlet</span> and ' +
                '<span class="user-group-mention" data-user-group-id="5">@support</span></p>',
        );
        const range = document.createRange();
        range.setStart(text_in(content.querySelector(".user-mention")), 4);
        range.setEnd(text_in(content.querySelector(".user-group-mention")), 3);
        expect(copy(range, feed).handled).toBe(false);
        expect(selected_html()).toBe(content.querySelector("p")?.innerHTML);
    });

    it("grows to whole inline math", () => {
        const feed = make_feed();
        const math = (tex: string): string =>
            `<span class="katex"><span class="katex-mathml">${tex}</span>` +
            `<span class="katex-html"><span>${tex}</span></span></span>`;
        const content = show_content(feed, 3, `<p>${math("a+b")} or ${math("c+d")}</p>`);
        const parts = content.querySelectorAll(":scope .katex-html > span");
        const range = document.createRange();
        range.setStart(text_in(parts[0]), 1);
        range.setEnd(text_in(parts[1]), 1);
        expect(copy(range, feed).handled).toBe(false);
        expect(selected_html()).toBe(`${math("a+b")} or ${math("c+d")}`);
    });

    it("grows to whole math blocks", () => {
        const feed = make_feed();
        const block =
            '<span class="katex-display"><span class="katex">' +
            '<span class="katex-mathml">x</span><span class="katex-html">x + 1</span></span></span>';
        const content = show_content(feed, 3, `<p>${block}</p>`);
        const text = text_in(content.querySelector(".katex-html"));
        const range = document.createRange();
        range.setStart(text, 1);
        range.setEnd(text, 3);
        copy(range, feed);
        expect(selected_html()).toContain('<span class="katex-mathml">x</span>');
        expect(selected_html()).toContain("x + 1");
    });

    it("grows to whole times, and keeps their date for pasting", () => {
        const feed = make_feed();
        const time = (datetime: string, shown: string): string =>
            `<time datetime="${datetime}"><span class="timestamp-content-wrapper">` +
            `<i class="icon"></i>${shown}</span></time>`;
        const content = show_content(
            feed,
            3,
            `<p>${time("2026-01-02T03:04:00Z", "Jan 2")} to ${time("2026-01-03T03:04:00Z", "Jan 3")}</p>`,
        );
        const wrappers = content.querySelectorAll(".timestamp-content-wrapper");
        const range = document.createRange();
        range.setStart(wrappers[0]!.lastChild!, 2);
        range.setEnd(wrappers[1]!.lastChild!, 2);
        expect(copy(range, feed).handled).toBe(false);
        expect(selected_html()).toContain(
            '<span data-datetime="2026-01-02T03:04:00Z">Jan 2</span>',
        );
        expect(selected_html()).toContain(
            '<span data-datetime="2026-01-03T03:04:00Z">Jan 3</span>',
        );
    });

    it("copies part of a code block as a code block of its language", () => {
        const feed = make_feed();
        const content = show_content(
            feed,
            3,
            '<div class="codehilite" data-code-language="Python"><pre><code>' +
                '<span class="k">def</span> <span class="nf">func</span></code></pre></div>',
        );
        const range = document.createRange();
        range.setStart(text_in(content.querySelector(".k")), 0);
        range.setEnd(text_in(content.querySelector(".nf")), 4);
        const copied = copy(range, feed);
        expect(copied.handled).toBe(true);
        expect(copied.html).toBe(
            '<div class="codehilite" data-code-language="Python"><pre><code>' +
                '<span class="k">def</span> <span class="nf">func</span></code></pre></div>',
        );
    });

    it("leaves a selection that ends outside the code block to the browser", () => {
        const feed = make_feed();
        const content = show_content(
            feed,
            3,
            '<div class="codehilite"><pre><code><span class="k">def</span></code></pre></div>' +
                "<p>after</p>",
        );
        const range = document.createRange();
        range.setStart(text_in(content.querySelector(".k")), 0);
        range.setEnd(text_in(content.querySelector("p")), 2);
        expect(copy(range, feed).handled).toBe(false);
    });
});

describe("a selection across messages", () => {
    it("marks a cut that is not in a paragraph", () => {
        const feed = make_feed();
        const start = show_content(feed, 3, "<ul><li>first</li><li>second</li></ul>");
        const end = show_content(feed, 4, "<ul><li>third</li><li>fourth</li></ul>");
        const range = document.createRange();
        range.setStart(text_in(start.querySelectorAll("li")[1]), 3);
        range.setEnd(text_in(end.querySelector("li")), 3);
        expect(copy(range, feed).html).toBe(
            "<b>Desdemona: </b><span>...</span><ul><li>ond</li></ul>" +
                "<p></p><b>Desdemona: </b><ul><li>thi</li></ul><span>...</span>",
        );
    });

    it("puts a /me message on lines of its own", () => {
        const feed = make_feed();
        const content = content_of(feed, 4);
        content.className = "message-status-text";
        content.textContent = "waves";
        const range = document.createRange();
        range.setStartBefore(content_of(feed, 3));
        range.setEndAfter(content);
        expect(copy(range, feed).html).toContain(
            '<b>Desdemona: </b><div><div class="message-status-text">waves</div></div>',
        );
    });

    it("marks a cut at the end when only the end of the message is left out", () => {
        const feed = make_feed();
        const range = document.createRange();
        // Starts after the content of the message before.
        range.setStartAfter(content_of(feed, 3));
        range.setEnd(text_in(content_of(feed, 4).querySelector("p")), 4);
        expect(copied_lines(copy(range, feed).html)).toEqual(["Desdemona:", "copy..."]);
    });

    it("leaves out the date where the header shows none", () => {
        const feed = make_feed();
        const range = document.createRange();
        range.setStartBefore(content_of(feed, 2));
        range.setEndAfter(content_of(feed, 3));
        const copied = copy(range, feed, {...context, recipient_date: () => ""});
        expect(copied_lines(copied.html)).toContain("Verona > copy-paste-topic #1");
    });

    it("skips messages that are gone", () => {
        const feed = make_feed();
        const range = document.createRange();
        range.setStartBefore(content_of(feed, 3));
        range.setEndAfter(content_of(feed, 5));
        const copied = copy(range, feed, {
            ...context,
            message: (message_id) => (message_id === 4 ? undefined : messages.get(message_id)),
        });
        expect(copied_lines(copied.html)).toEqual([
            "Desdemona:",
            "copy paste test C",
            "Desdemona:",
            "copy paste test E",
        ]);
    });

    it("leaves a selection without message content to the browser", () => {
        const feed = make_feed();
        const senders = feed.querySelectorAll(".message-sender");
        const range = document.createRange();
        range.setStartAfter(content_of(feed, 3));
        range.setEndAfter(senders[3]!);
        expect(copy(range, feed).handled).toBe(false);
    });
});

// Firefox before version 147 selects several ranges around what can
// not be selected. jsdom, like Chrome, only ever keeps one.
describe("a selection of several ranges", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    function select_ranges(ranges: Range[]): Selection {
        const selection = window.getSelection()!;
        vi.spyOn(selection, "rangeCount", "get").mockReturnValue(ranges.length);
        vi.spyOn(selection, "getRangeAt").mockImplementation((index) => ranges[index]!);
        vi.spyOn(selection, "isCollapsed", "get").mockReturnValue(ranges.length === 0);
        return selection;
    }

    function range_between(
        start: Node,
        start_offset: number,
        end: Node,
        end_offset: number,
    ): Range {
        const range = document.createRange();
        range.setStart(start, start_offset);
        range.setEnd(end, end_offset);
        return range;
    }

    function copy_selection(feed: HTMLElement): Copied {
        const data = new Map<string, string>();
        const handled = copy_handler(
            {clipboardData: {setData: (format, value) => void data.set(format, value)}},
            feed,
            context,
        );
        return {handled, html: data.get("text/html") ?? "", text: data.get("text/plain") ?? ""};
    }

    it("copies the first and last messages whole", () => {
        const feed = make_feed();
        const texts = [3, 4, 5].map((id) => text_in(content_of(feed, id).querySelector("p")));
        const ranges = [
            range_between(texts[0]!, 5, texts[0]!, 10),
            range_between(texts[1]!, 0, texts[1]!, 5),
            range_between(texts[2]!, 0, texts[2]!, 4),
        ];
        select_ranges(ranges);
        const copied = copy_selection(feed);
        expect(copied.handled).toBe(true);
        expect(copied_lines(copied.html)).toEqual([
            "Desdemona:",
            "copy paste test C",
            "Desdemona:",
            "copy paste test D",
            "Desdemona:",
            "copy paste test E",
        ]);
        // The selection grows at its two ends only.
        expect(ranges[0]?.toString()).toBe("copy paste");
        expect(ranges[1]?.toString()).toBe("copy ");
        expect(ranges[2]?.toString()).toBe("copy paste test E");
    });

    it("copies the only message whole", () => {
        const feed = make_feed();
        const text = text_in(content_of(feed, 5).querySelector("p"));
        const below = document.createElement("div");
        feed.append(below);
        // The selection ends below the feed's last message.
        select_ranges([range_between(text, 0, text, 4), range_between(text, 5, below, 0)]);
        expect(copied_lines(copy_selection(feed).html)).toEqual([
            "Desdemona:",
            "copy paste test E",
        ]);
    });

    it("ignores ranges outside the feed", () => {
        const feed = make_feed();
        const outside = document.createElement("p");
        outside.textContent = "outside";
        document.body.prepend(outside);
        const text = text_in(content_of(feed, 3).querySelector("p"));
        const selection = select_ranges([
            range_between(text_in(outside), 0, text_in(outside), 3),
            range_between(text, 0, text, 4),
        ]);
        expect(selected_message_ids(selection, feed)).toEqual([3]);
    });

    it("leaves ranges in the opposite order to the browser", () => {
        const feed = make_feed();
        const first = text_in(content_of(feed, 3).querySelector("p"));
        const last = text_in(content_of(feed, 4).querySelector("p"));
        select_ranges([range_between(last, 0, last, 4), range_between(first, 0, first, 4)]);
        expect(copy_selection(feed).handled).toBe(false);
    });

    it("leaves an empty selection to the browser", () => {
        const feed = make_feed();
        const selection = select_ranges([]);
        expect(copy_selection(feed).handled).toBe(false);
        expect(selected_message_ids(selection, feed)).toEqual([]);
    });
});

describe("selected_message_ids", () => {
    function select(range: Range): Selection {
        const selection = window.getSelection()!;
        selection.removeAllRanges();
        selection.addRange(range);
        return selection;
    }

    it("lists the messages whose content is selected", () => {
        const feed = make_feed();
        const range = document.createRange();
        range.setStartAfter(content_of(feed, 2));
        range.setEndAfter(content_of(feed, 4));
        expect(selected_message_ids(select(range), feed)).toEqual([3, 4]);
    });

    it("lists none where no message is selected", () => {
        const feed = make_feed();
        const range = document.createRange();
        range.selectNodeContents(feed.querySelector(":scope .recipient-header")!);
        expect(selected_message_ids(select(range), feed)).toEqual([]);
        expect(copy(range, feed).handled).toBe(false);
    });
});

describe("copy_context", () => {
    const state = make_app_state({
        messages: {
            1: make_channel_message({id: 1, stream_id: 9, topic: "lunch"}),
            2: make_channel_message({id: 2, stream_id: 9, topic: ""}),
            3: make_channel_message({id: 3, stream_id: 404, topic: "lunch"}),
            4: make_direct_message({id: 4, recipient_ids: [8, 11]}),
            5: make_channel_message({id: 5, stream_id: 12, topic: "lunch"}),
        },
        archived_channels: {12: make_channel({stream_id: 12, name: "Rome", is_archived: true})},
    });
    const app_context = copy_context(state, (message_id) => `date of ${message_id}`);

    it("names each kind of conversation", () => {
        const recipient_text = (id: number): string =>
            app_context.recipient_text(app_context.message(id)!);
        expect(recipient_text(1)).toBe("Denmark > lunch");
        expect(recipient_text(2)).toBe("Denmark > general chat");
        expect(recipient_text(3)).toBe(" > lunch");
        expect(recipient_text(4)).toBe("You and King Hamlet");
        expect(recipient_text(5)).toBe("Rome > lunch");
        expect(app_context.recipient_date(1)).toBe("date of 1");
    });
});

describe("install_copy_handler", () => {
    function copy_event(): Event {
        const event = new Event("copy", {bubbles: true, cancelable: true});
        Object.defineProperty(event, "clipboardData", {value: {setData: vi.fn()}});
        document.dispatchEvent(event);
        return event;
    }

    it("handles copies of the feed until it is removed", () => {
        const feed = make_feed();
        const remove = install_copy_handler(feed, context);
        copy_messages_of(feed, 3, 3);
        expect(copy_event().defaultPrevented).toBe(false);
        copy_messages_of(feed, 3, 4);
        expect(copy_event().defaultPrevented).toBe(true);
        remove();
        expect(copy_event().defaultPrevented).toBe(false);
    });
});
