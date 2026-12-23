// @vitest-environment jsdom

import {afterEach, expect, it, vi} from "vitest";

import {create_textarea_tools} from "../../src/compose/textarea_tools.ts";

const offer_code_languages = vi.fn<() => void>();

afterEach(() => {
    offer_code_languages.mockReset();
    document.body.replaceChildren();
});

function make_textarea(value: string, start: number, end = start): HTMLTextAreaElement {
    const textarea = document.createElement("textarea");
    textarea.value = value;
    document.body.append(textarea);
    textarea.focus();
    textarea.setSelectionRange(start, end);
    return textarea;
}

it("formats and inserts at the cursor", () => {
    const textarea = make_textarea("see here", 4, 8);
    const tools = create_textarea_tools({get_textarea: () => textarea, offer_code_languages});
    tools.format("bold");
    expect(textarea.value).toBe("see **here**");
    textarea.setSelectionRange(4, 4);
    tools.insert_inline(":smile:");
    expect(textarea.value).toBe("see :smile: **here**");
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    tools.insert_block("```quote", 1);
    expect(textarea.value).toBe("see :smile: **here**\n```quote\n");
    expect(offer_code_languages).not.toHaveBeenCalled();
});

it("offers languages for a new code block, not for code in a line", () => {
    const line = make_textarea("x = 1", 0, 5);
    const get_textarea = vi.fn(() => line);
    const tools = create_textarea_tools({get_textarea, offer_code_languages});
    tools.format("code");
    expect(line.value).toBe("`x = 1`");
    expect(offer_code_languages).not.toHaveBeenCalled();

    const lines = make_textarea("x = 1\ny = 2", 0, 11);
    get_textarea.mockReturnValue(lines);
    tools.format("code");
    expect(lines.value).toBe("```\nx = 1\ny = 2\n```");
    expect(offer_code_languages).toHaveBeenCalledOnce();
});

it("does nothing without a text area", () => {
    const tools = create_textarea_tools({get_textarea: () => undefined, offer_code_languages});
    tools.format("code");
    tools.insert_inline("x");
    tools.insert_block("x", 1);
    expect(offer_code_languages).not.toHaveBeenCalled();
});
