// @vitest-environment jsdom

import {afterEach, describe, expect, it} from "vitest";

import {
    apply_selection,
    changed_range,
    has_mac_keyboard,
    replace_in_textarea,
    text_direction,
    textarea_selection,
} from "../../src/compose/compose_textarea.ts";

afterEach(() => {
    document.body.replaceChildren();
});

describe("changed_range", () => {
    it("finds the replaced part", () => {
        expect(changed_range("hello world", "hello **world**")).toEqual({
            start: 6,
            end: 11,
            text: "**world**",
        });
        expect(changed_range("abc", "abc")).toEqual({start: 3, end: 3, text: ""});
        expect(changed_range("a**b**c", "abc")).toEqual({start: 1, end: 6, text: "b"});
        expect(changed_range("", "x")).toEqual({start: 0, end: 0, text: "x"});
        expect(changed_range("aa", "aaa")).toEqual({start: 2, end: 2, text: "a"});
    });
});

describe("text_direction", () => {
    it("leaves an empty field in the direction of the app", () => {
        expect(text_direction("")).toBeUndefined();
    });

    it("reads a quote in the direction of what it quotes", () => {
        expect(text_direction("שלום")).toBe("auto");
        expect(text_direction("```quote\nשלום\n```")).toBe("rtl");
        expect(text_direction("```quote\n12: hello שלום\n```")).toBe("ltr");
        expect(text_direction("```quote")).toBe("ltr");
    });
});

describe("apply_selection", () => {
    function make_textarea(value: string): {field: HTMLTextAreaElement; inputs: string[]} {
        const field = document.createElement("textarea");
        field.value = value;
        document.body.append(field);
        const inputs: string[] = [];
        field.addEventListener("input", () => {
            inputs.push(field.value);
        });
        return {field, inputs};
    }

    it("replaces the text and selection with an input event", () => {
        const {field, inputs} = make_textarea("one two");
        apply_selection(field, {text: "one *two*", start: 5, end: 8});
        expect(textarea_selection(field)).toEqual({text: "one *two*", start: 5, end: 8});
        expect(inputs).toEqual(["one *two*"]);
    });

    it("inserts many lines at once where the browser can", () => {
        const {field} = make_textarea("");
        const commands: [string, string][] = [];
        // jsdom has no editing commands. As in Firefox, a textarea
        // does not take HTML.
        Object.defineProperty(document, "execCommand", {
            configurable: true,
            value(command: string, _show_ui: boolean, text: string) {
                commands.push([command, text]);
                if (command === "insertText") {
                    field.setRangeText(text);
                }
                return command === "insertText";
            },
        });
        try {
            apply_selection(field, {text: "one", start: 3, end: 3});
            apply_selection(field, {text: "one\n<b>", start: 7, end: 7});
        } finally {
            Reflect.deleteProperty(document, "execCommand");
        }
        expect(commands).toEqual([
            ["insertText", "one"],
            ["insertHTML", "\n&lt;b&gt;"],
            ["insertText", "\n<b>"],
        ]);
        expect(field.value).toBe("one\n<b>");
    });

    it("deletes text", () => {
        const {field, inputs} = make_textarea("one *two*");
        apply_selection(field, {text: "one two", start: 4, end: 7});
        expect(textarea_selection(field)).toEqual({text: "one two", start: 4, end: 7});
        expect(inputs).toEqual(["one two"]);
    });

    it("edits without focus", () => {
        const {field, inputs} = make_textarea("one");
        const other = document.createElement("input");
        document.body.append(other);
        other.focus();
        apply_selection(field, {text: "one two", start: 7, end: 7}, {focus: false});
        expect(field.value).toBe("one two");
        expect(inputs).toEqual(["one two"]);
        expect(document.activeElement).toBe(other);
    });

    it("only moves the selection when the text is the same", () => {
        const {field, inputs} = make_textarea("same");
        apply_selection(field, {text: "same", start: 1, end: 3});
        expect(textarea_selection(field)).toEqual({text: "same", start: 1, end: 3});
        expect(inputs).toEqual([]);
    });
});

describe("replace_in_textarea", () => {
    it("replaces the first copy of a text, wherever the cursor is", () => {
        const textarea = document.createElement("textarea");
        textarea.value = "[x] and [x]";
        // The box closed meanwhile.
        expect(replace_in_textarea(textarea, "[x]", "y")).toBe(false);
        expect(replace_in_textarea(undefined, "[x]", "y")).toBe(false);
        document.body.append(textarea);
        expect(replace_in_textarea(textarea, "[x]", "y")).toBe(true);
        expect(textarea.value).toBe("y and [x]");
        expect(document.activeElement).toBe(document.body);
        expect(replace_in_textarea(textarea, "[z]", "y")).toBe(false);
    });
});

describe("has_mac_keyboard", () => {
    it("checks the platform", () => {
        expect(has_mac_keyboard()).toBe(/mac/i.test(navigator.platform));
    });
});
