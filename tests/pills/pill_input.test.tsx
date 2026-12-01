import {render} from "@solidjs/web";
import {createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {PillInput} from "../../src/pills/pill_input.tsx";

const fruits = ["apple", "banana", "cherry"];

let dispose: (() => void) | undefined;

beforeEach(() => {
    // jsdom does not lay out, so it has no scrollIntoView.
    Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();
});

// A pill input of fruits, which suggests all of them for an empty
// input when suggest_all is set.
function render_fruits(options: {chosen?: string[]; suggest_all?: boolean} = {}): {
    container: HTMLElement;
    input: HTMLInputElement;
    chosen: () => string[];
} {
    const container = document.createElement("div");
    document.body.append(container);
    const [chosen, set_chosen] = createSignal(options.chosen ?? []);
    dispose = render(
        () => (
            <PillInput
                pills={chosen().map((name) => ({key: name, name, image: () => <span />}))}
                on_remove={(index) => {
                    set_chosen(chosen().filter((_, i) => i !== index));
                }}
                get_suggestions={(query) =>
                    query === "" && options.suggest_all !== true
                        ? []
                        : fruits.filter(
                              (fruit) => fruit.includes(query) && !chosen().includes(fruit),
                          )
                }
                on_choose={(fruit) => {
                    set_chosen([...chosen(), fruit]);
                }}
                render_suggestion={(fruit) => <span class="fruit">{fruit}</span>}
                suggestions_label="Fruits"
                placeholder="Add fruits"
                label="Fruits chosen"
            />
        ),
        container,
    );
    flush();
    return {container, input: container.querySelector("input")!, chosen};
}

function type(input: HTMLInputElement, text: string): void {
    input.value = text;
    input.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

function key(input: HTMLInputElement, name: string): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {key: name, bubbles: true, cancelable: true});
    input.dispatchEvent(event);
    flush();
    return event;
}

function suggestions(container: HTMLElement): string[] {
    return [...container.querySelectorAll(".fruit")].map((fruit) => fruit.textContent);
}

describe("PillInput", () => {
    it("picks suggestions with the keyboard, and Backspace removes pills", () => {
        const {container, input, chosen} = render_fruits();
        expect(input.placeholder).toBe("Add fruits");
        type(input, "an");
        expect(suggestions(container)).toEqual(["banana"]);
        key(input, "Enter");
        expect(chosen()).toEqual(["banana"]);
        expect(input.value).toBe("");
        expect(input.placeholder).toBe("");
        type(input, "e");
        expect(suggestions(container)).toEqual(["apple", "cherry"]);
        key(input, "ArrowDown");
        expect(
            container.querySelector("[role='option'][aria-selected='true'] .fruit")?.textContent,
        ).toBe("cherry");
        key(input, "Tab");
        expect(chosen()).toEqual(["banana", "cherry"]);
        // Enter without a suggestion does not submit a form.
        expect(key(input, "Enter").defaultPrevented).toBe(true);
        key(input, "Backspace");
        expect(chosen()).toEqual(["banana"]);
        container.querySelector<HTMLButtonElement>("[aria-label='Remove banana']")!.click();
        flush();
        expect(chosen()).toEqual([]);
    });

    it("suggests on focus where an empty input has suggestions", () => {
        const {container, input, chosen} = render_fruits({suggest_all: true});
        expect(suggestions(container)).toEqual([]);
        input.dispatchEvent(new FocusEvent("focus"));
        flush();
        expect(suggestions(container)).toEqual(fruits);
        // Tab in the empty input moves on, rather than picks.
        expect(key(input, "Tab").defaultPrevented).toBe(false);
        expect(chosen()).toEqual([]);
        expect(suggestions(container)).toEqual([]);
        input.dispatchEvent(new FocusEvent("focus"));
        flush();
        // Escape closes the suggestions, and not what holds the input.
        const escape = key(input, "Escape");
        expect(escape.defaultPrevented).toBe(true);
        expect(suggestions(container)).toEqual([]);
        input.dispatchEvent(new FocusEvent("focus"));
        flush();
        input.dispatchEvent(new FocusEvent("blur"));
        flush();
        expect(suggestions(container)).toEqual([]);
    });
});
