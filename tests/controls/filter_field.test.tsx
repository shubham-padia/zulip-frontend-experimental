import {render} from "@solidjs/web";
import {createSignal, flush} from "solid-js";
import {expect, it, vi} from "vitest";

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
    // Zulip's other name for Esc.
    set_text("design");
    flush();
    expect(press_esc({key: "[", ctrlKey: true})).toBe(false);
    expect(text()).toBe("");
    set_text("design");
    set_keeps_text(true);
    flush();
    expect(press_esc()).toBe(true);
    expect(text()).toBe("design");
    dispose();
});

it("keeps the focus in its text after a press beside it", () => {
    const dispose = render(
        () => <FilterField value="a" label="Filter" placeholder="Filter" on_input={vi.fn()} />,
        document.body,
    );
    flush();
    const input = document.querySelector("input")!;
    const press = (element: Element): boolean =>
        element.dispatchEvent(new MouseEvent("mousedown", {bubbles: true, cancelable: true}));
    // The browser puts the caret where the text was pressed.
    expect(press(input)).toBe(true);
    for (const selector of [".filter-field", ".filter-field-icon", "button"]) {
        input.blur();
        expect(press(document.querySelector(selector)!)).toBe(false);
        expect(document.activeElement).toBe(input);
    }
    dispose();
});

it("keeps the keys of its clear button from the list it is in", () => {
    const on_key = vi.fn();
    const dispose = render(
        () => (
            // The keys come from the field.
            <div onKeyDown={on_key}>
                <FilterField value="a" label="Filter" placeholder="Filter" on_input={vi.fn()} />
            </div>
        ),
        document.body,
    );
    flush();
    const button = document.querySelector("button")!;
    button.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}));
    expect(on_key).not.toHaveBeenCalled();
    button.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}));
    expect(on_key).toHaveBeenCalledTimes(1);
    // Nor does a press take the focus from the field.
    const press = new MouseEvent("mousedown", {bubbles: true, cancelable: true});
    button.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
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
