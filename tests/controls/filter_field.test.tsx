import {render} from "@solidjs/web";
import {createSignal, flush} from "solid-js";
import {expect, it} from "vitest";

import {FilterField} from "../../src/controls/filter_field.tsx";

it("clears its text with Esc, and leaves a second one to what it is in", () => {
    const [text, set_text] = createSignal("design");
    const [keeps_text, set_keeps_text] = createSignal(false);
    const dispose = render(
        () => (
            <FilterField
                value={text()}
                label="Filter channels"
                placeholder="Filter"
                keeps_text_on_escape={keeps_text()}
                on_input={set_text}
            />
        ),
        document.body,
    );
    flush();
    // Whether something around the field gets the key.
    const press_esc = (init: KeyboardEventInit = {}): boolean => {
        let got_key = false;
        const listener = (): void => {
            got_key = true;
        };
        document.body.addEventListener("keydown", listener);
        const event = new KeyboardEvent("keydown", {
            key: "Escape",
            bubbles: true,
            cancelable: true,
            ...init,
        });
        document.querySelector("input")!.dispatchEvent(event);
        document.body.removeEventListener("keydown", listener);
        flush();
        return got_key && !event.defaultPrevented;
    };
    // It ends the composition of an input method.
    expect(press_esc({isComposing: true})).toBe(true);
    expect(text()).toBe("design");
    expect(press_esc()).toBe(false);
    expect(text()).toBe("");
    expect(press_esc()).toBe(true);
    set_text("design");
    set_keeps_text(true);
    flush();
    expect(press_esc()).toBe(true);
    expect(text()).toBe("design");
    dispose();
});

it("clears its text with a button, and keeps the focus", () => {
    const [text, set_text] = createSignal("design");
    const dispose = render(
        () => (
            <FilterField
                value={text()}
                label="Filter channels"
                placeholder="Filter"
                on_input={set_text}
            />
        ),
        document.body,
    );
    flush();
    const clear = (): HTMLButtonElement | null =>
        document.querySelector("[aria-label='Clear filter']");
    clear()!.click();
    flush();
    expect(text()).toBe("");
    expect(clear()).toBeNull();
    expect(document.activeElement).toBe(document.querySelector("input"));
    dispose();
});
