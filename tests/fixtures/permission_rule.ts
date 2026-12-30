// The rules that say who has a permission
// (src/permission_rule/permission_rule.tsx), as tests use them.

import {flush} from "solid-js";
import {vi} from "vitest";

export function permission_rule(container: Element, label: string): HTMLElement {
    const rule = [...container.querySelectorAll<HTMLElement>(".permission-rule")].find(
        (element) => element.ariaLabel === label,
    );
    if (rule === undefined) {
        throw new Error(`No permission ${label}`);
    }
    return rule;
}

// The sentence and the number of people below it.
export function rule_text(rule: Element): string {
    return [...rule.querySelectorAll(":scope .permission-rule-text > p")]
        .map((line) => line.textContent)
        .join(" / ");
}

export function rule_names(rule: Element): string[] {
    return [...rule.querySelectorAll(":scope .permission-rule-name")].map(
        (name) => name.textContent,
    );
}

export function can_change_rule(rule: Element): boolean {
    return rule.querySelector("button") !== null;
}

export function open_chooser(rule: Element): void {
    // jsdom has no layout to scroll.
    Element.prototype.scrollIntoView = vi.fn();
    rule.querySelector<HTMLButtonElement>(":scope .permission-rule-button")!.click();
    flush();
}

export function chooser_field(rule: Element): HTMLInputElement {
    return rule.querySelector<HTMLInputElement>(":scope .permission-chooser input")!;
}

// The names in the open chooser, with a check mark at those chosen.
export function chooser_options(rule: Element): string[] {
    return [...rule.querySelectorAll<HTMLElement>('[role="option"]')].map(
        (option) =>
            `${option.querySelector(".permission-chooser-name")!.textContent}${option.ariaChecked === "true" ? " ✓" : ""}`,
    );
}

export function type_in_chooser(rule: Element, text: string): void {
    const field = chooser_field(rule);
    field.value = text;
    field.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

export function press_in_chooser(rule: Element, key: string): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true});
    (chooser_field(rule) ?? rule.querySelector(".permission-chooser")).dispatchEvent(event);
    flush();
    return event;
}

// Opens the chooser, unless it is open, clicks the choice of this name,
// and closes it.
export function choose_holder(rule: Element, name: string): void {
    if (rule.querySelector(".permission-chooser") === null) {
        open_chooser(rule);
    }
    const option = [...rule.querySelectorAll<HTMLElement>('[role="option"]')].find(
        (element) => element.querySelector(".permission-chooser-name")!.textContent === name,
    );
    if (option === undefined) {
        throw new Error(`No choice ${name}`);
    }
    option.click();
    flush();
    rule.querySelector(".permission-chooser")!.dispatchEvent(
        new KeyboardEvent("keydown", {key: "Escape", bubbles: true, cancelable: true}),
    );
    flush();
}
