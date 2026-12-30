// @vitest-environment jsdom
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {handle_file_tokens} from "../../src/compose/file_token_keys.ts";
import {expand_file_tokens, file_token} from "../../src/compose/file_tokens.ts";

const plan = file_token("plan.pdf");
const text = `ab${plan}cd`;
const end = 2 + plan.length;

let textarea: HTMLTextAreaElement;
let selections: {start: number; end: number}[];
let stop: () => void;

beforeEach(() => {
    textarea = document.createElement("textarea");
    document.body.append(textarea);
    textarea.value = text;
    textarea.focus();
    textarea.setSelectionRange(0, 0);
    selections = [];
    stop = handle_file_tokens(textarea, {
        copy(copied, clipboard) {
            clipboard.setData(
                "text/plain",
                expand_file_tokens(copied, () => "LINK"),
            );
        },
        pasted_text(clipboard) {
            const pasted = clipboard.getData("text/plain");
            return pasted.includes("LINK") ? pasted.replace("LINK", () => plan) : undefined;
        },
        on_selection(selection) {
            selections.push(selection);
        },
    });
});

afterEach(() => {
    stop();
    textarea.remove();
});

function select(start: number, selection_end = start): [number, number] {
    textarea.setSelectionRange(start, selection_end);
    document.dispatchEvent(new Event("selectionchange"));
    return [textarea.selectionStart, textarea.selectionEnd];
}

function press_delete(inputType: string): boolean {
    const event = new InputEvent("beforeinput", {inputType, cancelable: true});
    textarea.dispatchEvent(event);
    return event.defaultPrevented;
}

// Returns whether the browser's own copying or pasting was replaced, and
// what was copied.
function use_clipboard(type: "copy" | "cut" | "paste", pasted = ""): [boolean, string] {
    let copied = "";
    const event = new Event(type, {cancelable: true});
    Object.defineProperty(event, "clipboardData", {
        value: {
            getData: () => pasted,
            setData(_format: string, data: string) {
                copied = data;
            },
        },
    });
    textarea.dispatchEvent(event);
    return [event.defaultPrevented, copied];
}

describe("the cursor", () => {
    it("steps over a file, and says what is selected", () => {
        expect(select(2)).toEqual([2, 2]);
        expect(select(3)).toEqual([end, end]);
        expect(select(end - 1)).toEqual([2, 2]);
        expect(select(1, 5)).toEqual([1, end]);
        expect(selections.at(-1)).toEqual({start: 1, end});
    });

    it("gives up a selected file with the keyboard, but not with the pointer", () => {
        const press = (type: string): boolean => textarea.dispatchEvent(new Event(type));
        press("keydown");
        select(0, end);
        expect(select(0, end - 1)).toEqual([0, 2]);
        select(2, end + 1);
        expect(select(3, end + 1)).toEqual([end, end + 1]);
        press("pointerdown");
        select(0, end);
        expect(select(0, end - 1)).toEqual([0, end]);
    });

    it("is left alone in other fields, and once the field is gone", () => {
        textarea.blur();
        expect(select(3)).toEqual([3, 3]);
        textarea.focus();
        stop();
        expect(select(3)).toEqual([3, 3]);
    });
});

describe("deleting", () => {
    it("takes a file next to the cursor whole", () => {
        select(end);
        expect(press_delete("deleteContentBackward")).toBe(true);
        expect(textarea.value).toBe("abcd");
        expect(textarea.selectionStart).toBe(2);
        textarea.value = text;
        select(2);
        expect(press_delete("deleteContentForward")).toBe(true);
        expect(textarea.value).toBe("abcd");
    });

    it("leaves anything else to the browser", () => {
        select(2);
        expect(press_delete("deleteContentBackward")).toBe(false);
        expect(press_delete("insertText")).toBe(false);
        select(2, end);
        expect(press_delete("deleteContentBackward")).toBe(false);
        expect(textarea.value).toBe(text);
    });
});

describe("the clipboard", () => {
    it("has the Markdown of a file", () => {
        select(1, end);
        expect(use_clipboard("copy")).toEqual([true, "bLINK"]);
        expect(textarea.value).toBe(text);
        expect(use_clipboard("cut")).toEqual([true, "bLINK"]);
        expect(textarea.value).toBe("acd");
        select(0, 2);
        expect(use_clipboard("copy")).toEqual([false, ""]);
        textarea.value = text;
        textarea.readOnly = true;
        select(1, end);
        expect(use_clipboard("cut")).toEqual([true, "bLINK"]);
        expect(textarea.value).toBe(text);
    });

    it("has no files that are dragged, which browsers would change", () => {
        const drag = (): boolean =>
            textarea.dispatchEvent(new Event("dragstart", {cancelable: true}));
        select(0, 2);
        expect(drag()).toBe(true);
        select(1, end);
        expect(drag()).toBe(false);
    });

    it("gives a file of the message its chip back", () => {
        textarea.value = "ab";
        select(1);
        expect(use_clipboard("paste", "text")).toEqual([false, ""]);
        expect(use_clipboard("paste", "-LINK-")).toEqual([true, ""]);
        expect(textarea.value).toBe(`a-${plan}-b`);
        textarea.readOnly = true;
        expect(use_clipboard("paste", "LINK")).toEqual([false, ""]);
    });
});

it("keeps the cursor out of a file when the next key comes at once", () => {
    select(end);
    textarea.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowLeft"}));
    // The browser has not told of this yet.
    textarea.setSelectionRange(end - 1, end - 1);
    textarea.dispatchEvent(new KeyboardEvent("keydown", {key: "a"}));
    expect(textarea.selectionStart).toBe(2);

    textarea.setSelectionRange(3, 3);
    textarea.dispatchEvent(new InputEvent("beforeinput", {inputType: "insertText"}));
    expect(textarea.selectionStart).toBe(end);
});
