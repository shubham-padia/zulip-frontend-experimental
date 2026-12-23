import {expect, it} from "vitest";

import {make_narrow_url_context} from "../src/state/narrow_url_context.ts";
import {
    escape_markdown_syntax_characters,
    get_stream_link_syntax,
    get_stream_topic_link_syntax,
    unescape_markdown_syntax_characters,
} from "../src/topic_link_syntax.ts";

import {make_app_state} from "./fixtures/app_state.ts";
import {make_channel} from "./fixtures/example_channel.ts";

// As zulip/zulip's web/tests/topic_link_util.test.cjs (Apache-2.0).

const sweden = make_channel({stream_id: 1, name: "Sweden"});
const dollar = make_channel({stream_id: 6, name: "$$MONEY$$"});
const markdown = make_channel({stream_id: 7, name: "Markdown [md]"});
const url_context = make_narrow_url_context(
    make_app_state({channels: {1: sweden, 6: dollar, 7: markdown}}),
);

it("links channels, with a Markdown link for a name that breaks the syntax", () => {
    const link = (channel: typeof sweden): string => get_stream_link_syntax(channel, url_context);
    expect(link(sweden)).toBe("#**Sweden**");
    expect(link(dollar)).toBe("[#&#36;&#36;MONEY&#36;&#36;](#narrow/channel/6)");
    expect(link(markdown)).toBe("[#Markdown &#91;md&#93;](#narrow/channel/7-Markdown-.5Bmd.5D)");
});

it.each([
    ["topic", "#**Sweden>topic**"],
    ["", "#**Sweden>**"],
    [
        "test `test` test",
        "[#Sweden > test &#96;test&#96; test](#narrow/channel/1-Sweden/topic/test.20.60test.60.20test)",
    ],
    [
        "error due to *",
        "[#Sweden > error due to &#42;](#narrow/channel/1-Sweden/topic/error.20due.20to.20.2A)",
    ],
    ["greaterthan>", "[#Sweden > greaterthan&gt;](#narrow/channel/1-Sweden/topic/greaterthan.3E)"],
    ["swe$$dish", "[#Sweden > swe&#36;&#36;dish](#narrow/channel/1-Sweden/topic/swe.24.24dish)"],
    ["&a[b]", "[#Sweden > &amp;a&#91;b&#93;](#narrow/channel/1-Sweden/topic/.26a.5Bb.5D)"],
])("links the topic %j", (topic, expected) => {
    expect(get_stream_topic_link_syntax(sweden, topic, "general chat", url_context)).toBe(expected);
});

it("links topics of a channel whose name breaks the syntax", () => {
    expect(get_stream_topic_link_syntax(dollar, "dollar", "general chat", url_context)).toBe(
        "[#&#36;&#36;MONEY&#36;&#36; > dollar](#narrow/channel/6/topic/dollar)",
    );
    expect(get_stream_topic_link_syntax(dollar, "", "general chat", url_context)).toBe(
        "[#&#36;&#36;MONEY&#36;&#36; > general chat](#narrow/channel/6/topic/)",
    );
    // The message keeps the link working after the topic moves.
    expect(get_stream_topic_link_syntax(dollar, "dollar", "general chat", url_context, 12)).toBe(
        "[#&#36;&#36;MONEY&#36;&#36; > dollar](#narrow/channel/6/topic/dollar/with/12)",
    );
});

it("reads escaped names back", () => {
    const name = "`a` > *b* & [c] $$";
    expect(unescape_markdown_syntax_characters(escape_markdown_syntax_characters(name))).toBe(name);
});
