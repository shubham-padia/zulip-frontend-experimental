import {render} from "@solidjs/web";
import {createSignal, flush} from "solid-js";
import {afterEach, expect, it} from "vitest";

import type {FormatType} from "../../src/compose/compose_format.ts";
import {TextArea, one_line_formats, text_area_formats} from "../../src/controls/text_area.tsx";

let dispose: (() => void) | undefined;

afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();
});

function show_text_area(options: {
    formats?: FormatType[];
    maxlength?: number;
    disabled?: boolean;
}): HTMLTextAreaElement {
    const [text, set_text] = createSignal("a quiet place");
    dispose = render(
        () => <TextArea value={text()} on_input={set_text} {...options} />,
        document.body,
    );
    flush();
    return document.querySelector("textarea")!;
}

function button_names(): (string | null)[] {
    return [...document.querySelectorAll("button")].map((button) =>
        button.getAttribute("aria-label"),
    );
}

it("formats the selected text with its buttons and shortcuts", () => {
    const field = show_text_area({formats: text_area_formats});
    expect(button_names()).toEqual(["Bold", "Italic", "Link", "Bulleted list"]);
    field.setSelectionRange(2, 7);
    const bold = document.querySelector<HTMLButtonElement>("[aria-label=Bold]")!;
    // A press on it leaves the focus and the selection in the text.
    const press_event = new MouseEvent("mousedown", {bubbles: true, cancelable: true});
    bold.dispatchEvent(press_event);
    expect(press_event.defaultPrevented).toBe(true);
    bold.click();
    flush();
    expect(field.value).toBe("a **quiet** place");
    field.setSelectionRange(12, 17);
    const press = (key: string, shiftKey = false): KeyboardEvent => {
        const event = new KeyboardEvent("keydown", {
            key,
            shiftKey,
            ctrlKey: true,
            bubbles: true,
            cancelable: true,
        });
        field.dispatchEvent(event);
        flush();
        return event;
    };
    expect(press("i").defaultPrevented).toBe(true);
    expect(field.value).toBe("a **quiet** *place*");
    // It has no button for code.
    expect(press("C", true).defaultPrevented).toBe(false);
    expect(field.value).toBe("a **quiet** *place*");
});

it("offers no list where the text is one line", () => {
    show_text_area({formats: one_line_formats});
    expect(button_names()).toEqual(["Bold", "Italic", "Link"]);
});

it("tells how much of the allowed length is used", () => {
    const field = show_text_area({formats: text_area_formats, maxlength: 500});
    const length = document.querySelector(".text-area-length")!;
    expect(length.textContent).toBe("13 of 500");
    field.value = "quiet";
    field.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
    expect(length.textContent).toBe("5 of 500");
});

it("has no buttons for plain text, or if it can't be changed", () => {
    show_text_area({maxlength: 500});
    expect(document.querySelector(".text-area-foot")).toBeNull();
    dispose?.();
    show_text_area({formats: text_area_formats, disabled: true});
    expect(document.querySelector(".text-area-foot")).toBeNull();
});

it("grows with its text once it is changed, up to max_rows", () => {
    const changes: string[] = [];
    dispose = render(
        () => (
            <TextArea
                value=""
                rows={2}
                max_rows={5}
                on_input={() => undefined}
                on_change={(text) => {
                    changes.push(text);
                }}
            />
        ),
        document.body,
    );
    flush();
    const field = document.querySelector("textarea")!;
    field.style.lineHeight = "20px";
    field.style.padding = "0";
    let text_height = 0;
    Object.defineProperty(field, "scrollHeight", {get: () => text_height});
    const change = (value: string, height: number): number => {
        text_height = height;
        field.value = value;
        field.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
        return field.rows;
    };
    expect(change("four lines", 80)).toBe(4);
    expect(change("ten lines", 200)).toBe(5);
    expect(change("one line", 20)).toBe(2);
    expect(changes).toEqual(["four lines", "ten lines", "one line"]);
});
