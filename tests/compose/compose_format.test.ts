import {describe, expect, it} from "vitest";

import type {FormatType} from "../../src/compose/compose_format.ts";
import {
    format_shortcut,
    format_text,
    insert_block,
    insert_inline,
} from "../../src/compose/compose_format.ts";
import {is_url} from "../../src/compose/is_url.ts";
import {parse_selection, show_selection} from "../fixtures/text_selection.ts";

function format(marked: string, type: FormatType): string {
    return show_selection(format_text(parse_selection(marked), type));
}

describe("format_text", () => {
    it("toggles bold, italic and strikethrough", () => {
        expect(format("a «word» b", "bold")).toBe("a **«word»** b");
        expect(format("a **«word»** b", "bold")).toBe("a «word» b");
        expect(format("a «**word**» b", "bold")).toBe("a «word» b");
        expect(format("«word»", "italic")).toBe("*«word»*");
        expect(format("*«word»*", "italic")).toBe("«word»");
        expect(format("«*word*»", "italic")).toBe("«word»");
        expect(format("«~~word~~»", "strikethrough")).toBe("«word»");
        expect(format("|", "strikethrough")).toBe("~~|~~");
    });

    it("adds italics to bold text, and removes them from bold italics", () => {
        expect(format("**«word»**", "italic")).toBe("***«word»***");
        expect(format("***«word»***", "italic")).toBe("**«word»**");
        expect(format("«**word**»", "italic")).toBe("*«**word**»*");
        expect(format("«***word***»", "italic")).toBe("«**word**»");
    });

    it("leaves surrounding spaces out of the selection", () => {
        expect(format("a« word »b", "bold")).toBe("a **«word»** b");
    });

    it("formats links, selecting the url placeholder", () => {
        expect(format("«Zulip»", "link")).toBe("[Zulip](«url»)");
        expect(format("[Zulip](«url»)", "link")).toBe("Zulip|");
        expect(format("[Zulip](«https://zulip.com»)", "link")).toBe("Zulip «https://zulip.com»");
        expect(format("[«Zulip»](https://zulip.com)", "link")).toBe("«Zulip» https://zulip.com");
        expect(format("«[Zulip](url)»", "link")).toBe("«Zulip»");
    });

    it("uses inline code within a line, and a code block otherwise", () => {
        expect(format("a «x» b", "code")).toBe("a `«x»` b");
        expect(format("a «`x`» b", "code")).toBe("a «x» b");
        expect(format("text|", "code")).toBe("text\n```|\n\n```");
        expect(format("«one\ntwo»", "code")).toBe("```|\none\ntwo\n```");
    });

    it("uses inline math within a line, and a math block otherwise", () => {
        expect(format("«x^2»", "latex")).toBe("$$«x^2»$$");
        expect(format("«a\nb» c", "latex")).toBe("```math\n«a\nb»\n```\n c");
    });

    it("quotes the selection in a block", () => {
        expect(format("say «hi» now", "quote")).toBe("say \n```quote\n«hi»\n```\n now");
        expect(format("```quote\n«hi»\n```", "quote")).toBe("«hi»");
    });

    it("adds a spoiler with its header selected, and removes it", () => {
        expect(format("«secret»", "spoiler")).toBe("```spoiler «Header»\nsecret\n```");
        expect(format("«```spoiler Header\nsecret\n```»", "spoiler")).toBe("«Header\nsecret»");
        expect(format("«```spoiler \nsecret\n```»", "spoiler")).toBe("«secret»");
        expect(format("```spoiler «Head\nsecret»\n```", "spoiler")).toBe("«Head\nsecret»");
        expect(format("```spoiler \n«secret»\n```", "spoiler")).toBe("«secret»");
        expect(format("```spoiler Head\n«secret»\n```", "spoiler")).toBe("«Head\nsecret»");
        expect(format("```spoiler «Head»\nsecret\n```", "spoiler")).toBe("«Head\nsecret»");
        expect(format("```spoiler |\nsecret\n```", "spoiler")).toBe("«secret»");
        // As in Zulip, a new line left at the start is dropped.
        expect(format("\n«```spoiler \nsecret\n```»", "spoiler")).toBe("s«ecret»");
        expect(format("\n«```spoiler Head\nsecret\n```»", "spoiler")).toBe("H«ead\nsecret»");
        expect(format("a «b» c", "spoiler")).toBe("a \n```spoiler «Header»\nb\n```\n c");
    });

    it("toggles lists on whole lines", () => {
        expect(format("o«ne\ntw»o\nthree", "bulleted")).toBe("«- one\n- two»\n\nthree");
        expect(format("«- one\n- two»", "bulleted")).toBe("«one\ntwo»");
        expect(format("«- one\n\n- two»", "numbered")).toBe("«1. one\n\n2. two»");
        expect(format("«1. one\n2. two»", "numbered")).toBe("«one\ntwo»");
        expect(format("intro\n|", "bulleted")).toBe("intro\n- |");
        expect(format("«- one\n2. two»", "numbered")).toBe("«1. one\n2. two»");
    });
});

// The cases of format_text in zulip/zulip's
// web/tests/compose_ui.test.cjs (Apache-2.0).
describe("Zulip's cases of formatting text", () => {
    it.each<[FormatType, string, string]>([
        ["bold", "before «abc» after", "before **«abc»** after"],
        ["bold", "|", "**|**"],
        ["bold", "before **«abc»** after", "before «abc» after"],
        ["bold", "before «**abc**» after", "before «abc» after"],
        ["bold", "before ***«abc»*** after", "before *«abc»* after"],
        ["bold", "before «***abc***» after", "before «*abc*» after"],
        ["italic", "before «abc» after", "before *«abc»* after"],
        ["italic", "before *«abc»* after", "before «abc» after"],
        ["italic", "before «*abc*» after", "before «abc» after"],
        ["italic", "before ***«abc»*** after", "before **«abc»** after"],
        ["italic", "before «***abc***» after", "before «**abc**» after"],
        ["bulleted", "«first_item\nsecond_item»", "«- first_item\n- second_item»"],
        ["bulleted", "|", "- |"],
        ["bulleted", "first_line\n|", "first_line\n- |"],
        ["bulleted", "«\nfirst_item\nsecond_item»", "«\n- first_item\n- second_item»"],
        [
            "bulleted",
            "«\nfirst_item\n\nsecond_item\n\nthird_item»",
            "«\n- first_item\n\n- second_item\n\n- third_item»",
        ],
        [
            "bulleted",
            "«- first_item\n\n- second_item\n\n- third_item»",
            "«first_item\n\nsecond_item\n\nthird_item»",
        ],
        ["bulleted", "«1. first_item\n2. second_item»", "«- first_item\n- second_item»"],
        ["bulleted", "«- first_item\n- second_item»", "«first_item\nsecond_item»"],
        ["bulleted", "«* first_item\n* second_item»", "«first_item\nsecond_item»"],
        [
            "bulleted",
            "before_first\n«* first_item\n* second_item»\nafter_last",
            "before_first\n«first_item\nsecond_item»\nafter_last",
        ],
        ["numbered", "«first_item\nsecond_item»", "«1. first_item\n2. second_item»"],
        ["numbered", "|", "1. |"],
        ["numbered", "first_line\n|", "first_line\n1. |"],
        ["numbered", "«first_item\nsecond_item\n»", "«1. first_item\n2. second_item»\n"],
        [
            "numbered",
            "«\nfirst_item\n\nsecond_item\n\nthird_item»",
            "«\n1. first_item\n\n2. second_item\n\n3. third_item»",
        ],
        [
            "numbered",
            "«1. first_item\n\n2. second_item\n\n3. third_item»",
            "«first_item\n\nsecond_item\n\nthird_item»",
        ],
        ["numbered", "«- first_item\n- second_item»", "«1. first_item\n2. second_item»"],
        ["numbered", "«1. first_item\n2. second_item»", "«first_item\nsecond_item»"],
        ["numbered", "1. first_«item\n2. second»_item", "«first_item\nsecond_item»"],
        ["strikethrough", "before «abc» after", "before ~~«abc»~~ after"],
        ["strikethrough", "|", "~~|~~"],
        ["strikethrough", "before ~~«abc»~~ after", "before «abc» after"],
        ["strikethrough", "before «~~abc~~» after", "before «abc» after"],
        ["latex", "before «abc» after", "before $$«abc»$$ after"],
        [
            "latex",
            "Before\nBefore «this should\nbe math» After\nAfter",
            "Before\nBefore \n```math\n«this should\nbe math»\n```\n After\nAfter",
        ],
        ["latex", "«abc\ndef»", "```math\n«abc\ndef»\n```"],
        ["latex", "|", "```math\n|\n```"],
        ["latex", "before $$«abc»$$ after", "before «abc» after"],
        ["latex", "Before\n```math\n«abc\ndef»\n```\nAfter", "Before\n«abc\ndef»\nAfter"],
        ["latex", "before «$$abc$$» after", "before «abc» after"],
        ["latex", "Before\n«```math\nabc\ndef\n```»\nAfter", "Before\n«abc\ndef»\nAfter"],
        ["code", "before «abc» after", "before `«abc»` after"],
        [
            "code",
            "Before\nBefore «this should\nbe code» After\nAfter",
            "Before\nBefore \n```|\nthis should\nbe code\n```\n After\nAfter",
        ],
        ["code", "«abc\ndef»", "```|\nabc\ndef\n```"],
        ["code", "|", "```|\n\n```"],
        ["code", "before `«abc»` after", "before «abc» after"],
        ["code", "Before\n```\n«abc\ndef»\n```\nAfter", "Before\n«abc\ndef»\nAfter"],
        ["code", "before «`abc`» after", "before «abc» after"],
        ["code", "before\n«```\nabc\ndef\n```»\nafter", "before\n«abc\ndef»\nafter"],
        ["quote", "before «abc» after", "before \n```quote\n«abc»\n```\n after"],
        ["quote", "«abc\ndef»", "```quote\n«abc\ndef»\n```"],
        ["quote", "|", "```quote\n|\n```"],
        ["quote", "```quote\n«abc»\n```", "«abc»"],
        ["quote", "before\n```quote\n«abc\ndef»\n```\nafter", "before\n«abc\ndef»\nafter"],
        ["quote", "«```quote\nabc\n```»", "«abc»"],
        ["quote", "before\n«```quote\nabc\ndef\n```»\nafter", "before\n«abc\ndef»\nafter"],
        ["spoiler", "before «abc» after", "before \n```spoiler «Header»\nabc\n```\n after"],
        [
            "spoiler",
            "before «abc\ndef» after",
            "before \n```spoiler «Header»\nabc\ndef\n```\n after",
        ],
        ["spoiler", "before | after", "before \n```spoiler «Header»\n\n```\n after"],
        ["spoiler", "before\n```spoiler «Header»\nabc\n```\nafter", "before\n«Header\nabc»\nafter"],
        ["spoiler", "before\n```spoiler |\nabc\n```\nafter", "before\n«abc»\nafter"],
        ["spoiler", "before\n```spoiler Header\n«abc»\n```\nafter", "before\n«Header\nabc»\nafter"],
        ["spoiler", "before\n```spoiler \n«abc»\n```\nafter", "before\n«abc»\nafter"],
        ["spoiler", "before\n```spoiler «Header\nabc»\n```\nafter", "before\n«Header\nabc»\nafter"],
        ["spoiler", "before\n```spoiler «\nabc»\n```\nafter", "before\n«abc»\nafter"],
        ["spoiler", "before\n«```spoiler Header\nabc\n```»\nafter", "before\n«Header\nabc»\nafter"],
        ["spoiler", "before\n«```spoiler \nabc\n```»\nafter", "before\n«abc»\nafter"],
        ["link", "before «abc» after", "before [abc](«url») after"],
        ["link", "|", "[](«url»)"],
        ["link", "before [](«url») after", "before | after"],
        ["link", "before [](|) after", "before | after"],
        ["link", "before [](«def») after", "before «def» after"],
        ["link", "before [abc](«url») after", "before abc| after"],
        ["link", "before [abc](|) after", "before abc| after"],
        ["link", "before [abc](«def») after", "before abc «def» after"],
        ["link", "before [|](def) after", "before |def after"],
        ["link", "before [|](url) after", "before | after"],
        ["link", "before [|]() after", "before | after"],
        ["link", "before [«abc»](def) after", "before «abc» def after"],
        ["link", "before [«abc»](url) after", "before «abc» after"],
        ["link", "before [«abc»]() after", "before «abc» after"],
        ["link", "before «[abc](def)» after", "before «abc def» after"],
        ["link", "before «[abc](url)» after", "before «abc» after"],
        ["link", "before «[abc]()» after", "before «abc» after"],
        ["link", "before «[](def)» after", "before «def» after"],
        ["link", "before «[](url)» after", "before | after"],
        ["link", "before «[]()» after", "before | after"],
    ])("%s: %j", (type, before, after) => {
        expect(format(before, type)).toBe(after);
    });
});

describe("format_shortcut", () => {
    const keys = (
        key: string,
        modifiers: Partial<Pick<KeyboardEvent, "shiftKey" | "ctrlKey" | "metaKey" | "altKey">> = {},
    ): Pick<KeyboardEvent, "key" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey"> => ({
        key,
        shiftKey: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        ...modifiers,
    });

    it("uses Ctrl, or Cmd on a Mac", () => {
        expect(format_shortcut(keys("b", {ctrlKey: true}), false)).toBe("bold");
        expect(format_shortcut(keys("b", {metaKey: true}), false)).toBeUndefined();
        expect(format_shortcut(keys("B", {metaKey: true}), true)).toBe("bold");
        expect(format_shortcut(keys("b", {ctrlKey: true}), true)).toBeUndefined();
        expect(format_shortcut(keys("b"), false)).toBeUndefined();
        expect(format_shortcut(keys("b", {ctrlKey: true, altKey: true}), false)).toBeUndefined();
    });

    it("matches Zulip's shortcuts", () => {
        expect(format_shortcut(keys("i", {ctrlKey: true}), false)).toBe("italic");
        expect(format_shortcut(keys("I", {ctrlKey: true, shiftKey: true}), false)).toBeUndefined();
        expect(format_shortcut(keys("L", {ctrlKey: true, shiftKey: true}), false)).toBe("link");
        expect(format_shortcut(keys("l", {ctrlKey: true}), false)).toBeUndefined();
        expect(format_shortcut(keys("C", {ctrlKey: true, shiftKey: true}), false)).toBe("code");
        expect(format_shortcut(keys("c", {ctrlKey: true}), false)).toBeUndefined();
    });
});

describe("insert_block", () => {
    it("pads the block with new lines", () => {
        expect(show_selection(insert_block(parse_selection("|"), "[x]()"))).toBe("[x]()\n\n|");
        expect(show_selection(insert_block(parse_selection("text|"), "[x]()", 1))).toBe(
            "text\n[x]()\n|",
        );
        expect(show_selection(insert_block(parse_selection("a\n\n|\n\nb"), "X"))).toBe(
            "a\n\nX|\n\nb",
        );
    });
});

describe("insert_inline", () => {
    it("adds spaces where needed", () => {
        expect(show_selection(insert_inline(parse_selection("a|"), ":"))).toBe("a : |");
        expect(show_selection(insert_inline(parse_selection("a |b"), "x"))).toBe("a x |b");
        expect(show_selection(insert_inline(parse_selection("|"), ":"))).toBe(": |");
    });
});

describe("is_url", () => {
    it("matches is-url's loose check", () => {
        expect(is_url("https://zulip.com")).toBe(true);
        expect(is_url("//zulip.com/help")).toBe(true);
        expect(is_url("http://localhost:9991/#narrow")).toBe(true);
        expect(is_url("zulip.com")).toBe(false);
        expect(is_url("https://zulip")).toBe(false);
        expect(is_url("https://zulip.com and more")).toBe(false);
        expect(is_url("https://")).toBe(false);
    });
});
