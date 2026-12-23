// @vitest-environment jsdom

import {describe, expect, it} from "vitest";

import {message_text} from "../../src/rendered_markdown/message_text.ts";
import message_link_test_cases from "../fixtures/message_link_test_cases.json";

function text_of(content: string): string {
    return message_text({content, is_me_message: false, sender_full_name: "King Hamlet"});
}

// The line above a quote, with a link to the quoted message.
function said_line(href: string): string {
    return `<p><span class="user-mention">@Iago</span> <a href="${href}">said</a>:</p>`;
}

describe("quotes", () => {
    it.each(message_link_test_cases)(
        "collapse with the line above that links to a message on this server: $name",
        ({message_link, expected_output}) => {
            const line = expected_output ? "[…]" : "@Iago said:";
            expect(text_of(`${said_line(message_link)}<p>new</p>`)).toBe(`${line}new`);
        },
    );

    it("collapse one run at a time", () => {
        const quote = "<blockquote><p>old</p></blockquote>";
        expect(
            text_of(
                `<p>one</p>${quote}<p>two</p>${said_line("#narrow/dm/8-dm/near/5")}${quote}<p>three</p>`,
            ),
        ).toBe("one[…]two[…]three");
    });

    it("stay when there is nothing else", () => {
        expect(text_of("<blockquote>a</blockquote><blockquote>b</blockquote>")).toBe("ab");
        expect(text_of("<p>a</p><p>b</p>")).toBe("ab");
    });
});

it("shows emoji that no font can have by name", () => {
    const emoji = (code: string): string =>
        text_of(`<span class="emoji emoji-${code}">:man_cook:</span>`);
    expect(emoji("1f419")).toBe("🐙");
    expect(emoji("1f468-200d-1f373")).toBe("👨‍🍳");
    expect(emoji("1f468-110000-1f373")).toBe(":man_cook:");
});
