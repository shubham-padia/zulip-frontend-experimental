import {render} from "@solidjs/web";
import {createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {PillInput} from "../../src/pills/pill_input.tsx";
import {find_by_name} from "../fixtures/accessible_name.ts";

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

function key(input: HTMLElement, name: string): KeyboardEvent {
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
            container.querySelector(":scope [role='option'][aria-selected='true'] .fruit")
                ?.textContent,
        ).toBe("cherry");
        key(input, "Tab");
        expect(chosen()).toEqual(["banana", "cherry"]);
        // Enter without a suggestion does not submit a form.
        expect(key(input, "Enter").defaultPrevented).toBe(true);
        // The first Backspace only focuses the last pill, as a sign
        // that it is next to go.
        input.focus();
        key(input, "Backspace");
        expect(chosen()).toEqual(["banana", "cherry"]);
        const [banana, cherry] = container.querySelectorAll<HTMLElement>(".pill");
        expect(document.activeElement).toBe(cherry);
        key(cherry!, "ArrowLeft");
        expect(document.activeElement).toBe(banana);
        key(banana!, "ArrowRight");
        key(cherry!, "Backspace");
        expect(chosen()).toEqual(["banana"]);
        expect(document.activeElement).toBe(input);
        find_by_name(container, "Remove banana").click();
        flush();
        expect(chosen()).toEqual([]);
    });

    it("suggests for an empty input on a click and the down arrow", () => {
        const {container, input, chosen} = render_fruits({suggest_all: true});
        input.focus();
        flush();
        // Tab passes through quietly.
        expect(suggestions(container)).toEqual([]);
        input.click();
        flush();
        expect(suggestions(container)).toEqual(fruits);
        // Tab in the empty input moves on, rather than picks.
        expect(key(input, "Tab").defaultPrevented).toBe(false);
        expect(chosen()).toEqual([]);
        expect(suggestions(container)).toEqual([]);
        key(input, "ArrowDown");
        expect(suggestions(container)).toEqual(fruits);
        // Escape closes the suggestions, and not what holds the input.
        const escape = key(input, "Escape");
        expect(escape.defaultPrevented).toBe(true);
        expect(suggestions(container)).toEqual([]);
        container.querySelector<HTMLElement>(".member-pill-field")!.click();
        flush();
        expect(suggestions(container)).toEqual(fruits);
        // They close once one is chosen, and once the input is empty.
        key(input, "Enter");
        expect(chosen()).toEqual(["apple"]);
        expect(suggestions(container)).toEqual([]);
        type(input, "b");
        expect(suggestions(container)).toEqual(["banana"]);
        type(input, "");
        expect(suggestions(container)).toEqual([]);
        input.click();
        flush();
        input.dispatchEvent(new FocusEvent("blur"));
        flush();
        expect(suggestions(container)).toEqual([]);
    });

    it("marks text that has no suggestions on Enter", () => {
        const {input, chosen} = render_fruits();
        type(input, "kiwi");
        expect(input.getAttribute("aria-invalid")).toBeNull();
        key(input, "Enter");
        expect(input.getAttribute("aria-invalid")).toBe("true");
        expect(input.value).toBe("kiwi");
        expect(chosen()).toEqual([]);
        type(input, "ap");
        expect(input.getAttribute("aria-invalid")).toBeNull();
    });

    it("submits with a second Enter, and gets its focus back afterwards", () => {
        const container = document.createElement("div");
        document.body.append(container);
        const [chosen, set_chosen] = createSignal<string[]>([]);
        const [disabled, set_disabled] = createSignal(false);
        const on_submit = vi.fn(() => {
            set_disabled(true);
        });
        dispose = render(
            () => (
                <PillInput
                    pills={chosen().map((name) => ({key: name, name}))}
                    on_remove={() => undefined}
                    get_suggestions={(query) => fruits.filter((fruit) => fruit.includes(query))}
                    on_choose={(fruit) => {
                        set_chosen([...chosen(), fruit]);
                    }}
                    render_suggestion={(fruit) => <span class="fruit">{fruit}</span>}
                    suggestions_label="Fruits"
                    placeholder="Add fruits"
                    label="Fruits chosen"
                    disabled={disabled()}
                    on_submit={on_submit}
                />
            ),
            container,
        );
        flush();
        const input = (): HTMLInputElement => container.querySelector("input")!;
        input().focus();
        // There is nothing to submit yet.
        key(input(), "Enter");
        type(input(), "app");
        key(input(), "Enter");
        expect(chosen()).toEqual(["apple"]);
        expect(on_submit).not.toHaveBeenCalled();
        key(input(), "Enter");
        expect(on_submit).toHaveBeenCalledOnce();
        flush();
        expect(input().hidden).toBe(true);
        // As browsers do with a focused input that is disabled.
        input().blur();
        set_chosen([]);
        set_disabled(false);
        flush();
        expect(document.activeElement).toBe(input());
    });

    it("makes pills of text, and marks what cannot become one", () => {
        const container = document.createElement("div");
        document.body.append(container);
        const [chosen, set_chosen] = createSignal<string[]>([]);
        const [text, set_text] = createSignal("");
        dispose = render(
            () => (
                <PillInput<never>
                    pills={chosen().map((name) => ({key: name, name}))}
                    on_remove={(index) => {
                        set_chosen(chosen().filter((_, i) => i !== index));
                    }}
                    get_suggestions={() => []}
                    on_choose={() => undefined}
                    render_suggestion={() => undefined}
                    suggestions_label="Fruits"
                    placeholder=""
                    label="Fruits chosen"
                    input_label="Fruits, comma-separated"
                    text={text()}
                    on_text_change={set_text}
                    create_pills_from_text={(value) => {
                        const parts = value.split(",").map((part) => part.trim());
                        set_chosen([...chosen(), ...parts.filter((part) => fruits.includes(part))]);
                        return parts.filter((part) => !fruits.includes(part)).join(", ");
                    }}
                />
            ),
            container,
        );
        flush();
        const input = container.querySelector("input")!;
        const field = container.querySelector(".member-pill-field")!;
        expect(input.getAttribute("aria-label")).toBe("Fruits, comma-separated");
        type(input, "apple, kiwi");
        expect(text()).toBe("apple, kiwi");
        key(input, "Enter");
        expect(chosen()).toEqual(["apple"]);
        expect(text()).toBe("kiwi");
        expect(input.getAttribute("aria-invalid")).toBe("true");
        expect(field.classList.contains("member-pill-field-invalid")).toBe(true);
        expect(field.classList.contains("member-pill-field-shake")).toBe(true);
        field.dispatchEvent(new Event("animationend"));
        flush();
        expect(field.classList.contains("member-pill-field-shake")).toBe(false);
        // Editing the text clears the mark.
        type(input, "");
        expect(input.getAttribute("aria-invalid")).toBeNull();
        // Pasting makes pills of the text the paste makes.
        type(input, "cher");
        input.setSelectionRange(4, 4);
        const paste = new Event("paste", {bubbles: true, cancelable: true});
        Object.defineProperty(paste, "clipboardData", {
            value: {getData: () => "ry, banana"},
        });
        input.dispatchEvent(paste);
        flush();
        expect(paste.defaultPrevented).toBe(true);
        expect(chosen()).toEqual(["apple", "cherry", "banana"]);
        expect(input.value).toBe("");
        expect(input.getAttribute("aria-invalid")).toBeNull();
        // So does a comma, but only once the text is complete.
        set_chosen([]);
        type(input, "app");
        expect(key(input, ",").defaultPrevented).toBe(false);
        expect(input.value).toBe("app");
        expect(input.getAttribute("aria-invalid")).toBeNull();
        type(input, "apple");
        input.setSelectionRange(2, 2);
        expect(key(input, ",").defaultPrevented).toBe(false);
        input.setSelectionRange(5, 5);
        expect(key(input, ",").defaultPrevented).toBe(true);
        expect(chosen()).toEqual(["apple"]);
        expect(input.value).toBe("");
        expect(key(input, ",").defaultPrevented).toBe(false);
        // The form can clear the text.
        set_text("kiwi");
        flush();
        expect(input.value).toBe("kiwi");
    });
});
