// The list that finds and adds the members of a group or channel
// (src/member_table/member_finder.tsx), as tests use it.

import {flush} from "solid-js";

function finder(container: Element): HTMLElement {
    return container.querySelector<HTMLElement>(".member-finder")!;
}

export function finder_field(container: Element): HTMLInputElement {
    return finder(container).querySelector<HTMLInputElement>(":scope .member-finder-field input")!;
}

export function type_in_finder(container: Element, text: string): void {
    const input = finder_field(container);
    input.focus();
    input.value = text;
    input.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

export async function press_in_finder(container: Element, key: string): Promise<void> {
    finder_field(container).dispatchEvent(
        new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true}),
    );
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    flush();
}

// The rows of one of the lists, such as "Not in the group": each with
// its name, its other lines and labels, and its buttons.
export function finder_rows(container: Element, list_label: string): string[] {
    const list = [...finder(container).querySelectorAll("ul")].find(
        (element) => element.ariaLabel === list_label,
    );
    return [...(list?.children ?? [])].map((row) =>
        [
            ...row.querySelectorAll(
                ":scope :is(.member-finder-name-line, .member-finder-details, .member-finder-manager, .member-finder-enter, .action-button, .icon-button)",
            ),
        ]
            .map((part) => part.ariaLabel ?? part.textContent)
            .filter((text) => text !== "")
            .join(" | "),
    );
}

export function finder_names(container: Element, list_label: string): string[] {
    return finder_rows(container, list_label).map((row) => row.split(" | ", 1)[0]!);
}

export function finder_notes(container: Element): string[] {
    return [...finder(container).querySelectorAll(".member-finder-note")].map(
        (note) => note.textContent,
    );
}
