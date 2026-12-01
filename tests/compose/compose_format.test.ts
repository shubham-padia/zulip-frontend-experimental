import {describe, expect, it} from "vitest";

import type {FormatType, TextSelection} from "../../src/compose/compose_format.ts";
import {
    format_shortcut,
    format_text,
    insert_block,
    insert_inline,
    is_url,
    paste_url_as_link,
} from "../../src/compose/compose_format.ts";

// Writes a selection as text with the selection in «», or a single
// | for a cursor.
function show(selection: TextSelection): string {
    const {text, start, end} = selection;
    if (start === end) {
        return `${text.slice(0, start)}|${text.slice(start)}`;
    }
    return `${text.slice(0, start)}«${text.slice(start, end)}»${text.slice(end)}`;
}

function parse(marked: string): TextSelection {
    const cursor = marked.indexOf("|");
    if (cursor !== -1) {
        return {text: marked.replace("|", ""), start: cursor, end: cursor};
    }
    const start = marked.indexOf("«");
    const end = marked.indexOf("»") - 1;
    return {text: marked.replace("«", "").replace("»", ""), start, end};
}

function format(marked: string, type: FormatType): string {
    return show(format_text(parse(marked), type));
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
        expect(show(insert_block(parse("|"), "[x]()"))).toBe("[x]()\n\n|");
        expect(show(insert_block(parse("text|"), "[x]()", 1))).toBe("text\n[x]()\n|");
        expect(show(insert_block(parse("a\n\n|\n\nb"), "X"))).toBe("a\n\nX|\n\nb");
    });
});

describe("insert_inline", () => {
    it("adds spaces where needed", () => {
        expect(show(insert_inline(parse("a|"), ":"))).toBe("a : |");
        expect(show(insert_inline(parse("a |b"), "x"))).toBe("a x |b");
        expect(show(insert_inline(parse("|"), ":"))).toBe(": |");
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

describe("paste_url_as_link", () => {
    const paste = (marked: string, text: string): string | undefined => {
        const result = paste_url_as_link(parse(marked), text);
        return result === undefined ? undefined : show(result);
    };

    it("links the selection to a pasted URL", () => {
        expect(paste("See «the docs» now", " https://zulip.com/help \n")).toBe(
            "See [the docs](https://zulip.com/help)| now",
        );
        expect(paste("«spaced »", "https://a.co")).toBe("[spaced](https://a.co)| ");
    });

    it("leaves other pastes to the browser", () => {
        expect(paste("«text»", "not a url")).toBeUndefined();
        expect(paste("text|", "https://a.co")).toBeUndefined();
        expect(paste("«https://old.co»", "https://a.co")).toBeUndefined();
        expect(paste("[text](«url»)", "https://a.co")).toBeUndefined();
    });
});
