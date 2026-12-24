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
    document.querySelector<HTMLButtonElement>("[aria-label=Bold]")!.click();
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
