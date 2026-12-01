// Drives a SettingsDropdown as a user does: opens it from its button,
// filters it if it has a filter, and clicks an option by name. Tests
// that use these need stub_popover_api.

import {flush} from "solid-js";

export function dropdown_button(container: ParentNode, id: string): HTMLButtonElement {
    return container.querySelector<HTMLButtonElement>(`#${id}`)!;
}

function dropdown_of(button: HTMLButtonElement): HTMLElement {
    return button.closest<HTMLElement>(".settings-dropdown")!;
}

export function open_dropdown(button: HTMLButtonElement): HTMLElement {
    button.click();
    flush();
    return dropdown_of(button);
}

// Closes the open dropdown with a press on its button.
export function close_dropdown(button: HTMLButtonElement): void {
    button.click();
    flush();
}

// The names of the options the open dropdown lists.
export function dropdown_option_names(button: HTMLButtonElement): string[] {
    return [...dropdown_of(button).querySelectorAll(".settings-dropdown-option")].map(
        (option) => option.querySelector(".settings-dropdown-name")?.textContent ?? "",
    );
}

export function choose_dropdown_option(button: HTMLButtonElement, name: string): void {
    const dropdown = open_dropdown(button);
    const search = dropdown.querySelector<HTMLInputElement>(".settings-dropdown-search");
    if (search !== null) {
        search.value = name;
        search.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
    }
    const option = [...dropdown.querySelectorAll<HTMLElement>(".settings-dropdown-option")].find(
        (element) => element.querySelector(".settings-dropdown-name")?.textContent === name,
    );
    if (option === undefined) {
        throw new Error(`No dropdown option named ${name}`);
    }
    option.click();
    flush();
}
